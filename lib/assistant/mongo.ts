import type { Db } from 'mongodb'
import { bakeryBudgetUsd } from '@/lib/admin/budget'
import { getMongoDb } from '@/lib/workspace/mongo'
import { MAX_SAVED_CHATS } from './chats'
import { bakeryDailyTurns, DEFAULT_MONTHLY_BUDGET_USD, monthlyBudgetUsd } from './config'
import { costNanos, isPriced, withinBudget } from './cost'
import {
  dayWindow, MEMBER_LIMITS, retainedUntil, summarize, type AssistantState, type AssistantUsage, type AuditRecord, type Thread,
} from './state'

type Counter = { _id: string; bakeryId: string; userId?: string; scope?: string; count: number; expiresAt: Date }

let ready: Promise<unknown> | undefined

export async function assistantState(): Promise<AssistantState> {
  const db = await getMongoDb()
  ready ??= ensureAssistantIndexes(db).then(() => extendEarlyAudits(db)).catch(error => {
    ready = undefined
    throw error
  })
  await ready
  return createAssistantState(db, bakeryDailyTurns(), monthlyBudgetUsd())
}

export async function ensureAssistantIndexes(db: Db) {
  await db.collection('assistantThreads').createIndex({ bakeryId: 1, userId: 1, lastUsedAt: -1 })
  await Promise.all(['assistantThreads', 'assistantLimits', 'assistantAudit', 'assistantUsage'].flatMap(name => {
    const collection = db.collection(name)
    return [
      collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      collection.createIndex({ bakeryId: 1 }),
    ]
  }))
}

// Decisions saved before December 27, 2026 were given 12 months instead of 24. Nothing
// saved since can expire before this date, so later runs find nothing to do.
export async function extendEarlyAudits(db: Db) {
  const audit = db.collection<AuditRecord>('assistantAudit')
  for (const { _id, createdAt } of await audit.find({ expiresAt: { $lt: new Date('2028-12-26') } }).toArray()) {
    await audit.updateOne({ _id }, { $set: { expiresAt: retainedUntil(createdAt) } })
  }
}

export function createAssistantState(db: Db, bakeryTurns: number, budgetUsd = DEFAULT_MONTHLY_BUDGET_USD): AssistantState {
  const threads = db.collection<Thread>('assistantThreads')
  const limits = db.collection<Counter>('assistantLimits')
  const audit = db.collection<AuditRecord>('assistantAudit')
  const usage = db.collection<AssistantUsage>('assistantUsage')

  // One atomic increment per attempt, so simultaneous members cannot share a last turn.
  async function count(key: Pick<Counter, 'bakeryId' | 'userId' | 'scope'>, name: string, duration: number): Promise<number> {
    const end = (Math.floor(Date.now() / duration) + 1) * duration
    const increment = () => limits.findOneAndUpdate(
      { ...key, _id: `${name}:${duration}:${end}` },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(end) } },
      { upsert: true, returnDocument: 'after' }
    )
    // Two first attempts in a window can both try to insert the counter; the loser increments it instead.
    const counter = await increment().catch(error => {
      if ((error as { code?: number })?.code !== 11000) throw error
      return increment()
    })
    return counter?.count ?? Infinity
  }

  return {
    async takeTurn(owner) {
      if (!isPriced()) return 'unpriced'
      for (const { duration, maximum, result } of MEMBER_LIMITS) {
        if (await count(owner, owner.scope, duration) > maximum) return result
      }
      const { bakeryId } = owner
      // Checked when a message starts. Messages already being answered can go over by their own cost.
      const month = await usage.find({ bakeryId, day: { $gte: dayWindow(bakeryId).monthStart } }).toArray()
      let budget: number
      try {
        budget = await bakeryBudgetUsd(db, bakeryId) ?? budgetUsd
      } catch {
        // Without its budget we can't tell whether this bakery may spend more, so nothing is sent.
        console.error('A bakery’s AI budget could not be read, so its assistant is paused.')
        return 'budget-unknown'
      }
      if (!withinBudget(month, budget)) return 'bakery-month'
      return await count({ bakeryId }, `bakery:${bakeryId}`, 86_400_000) > bakeryTurns ? 'bakery-day' : 'ok'
    },
    async create(thread) {
      await threads.insertOne(thread)
    },
    load({ bakeryId, userId }, id) {
      return threads.findOne({ bakeryId, userId, _id: id, expiresAt: { $gt: new Date() } })
    },
    async list({ bakeryId, userId }) {
      const rows = await threads.find(
        { bakeryId, userId, lastUsedAt: { $ne: null }, expiresAt: { $gt: new Date() } },
        { projection: { messages: 0, pending: 0, audit: 0 } }
      ).sort({ lastUsedAt: -1 }).limit(MAX_SAVED_CHATS).toArray()
      return rows.map(summarize)
    },
    async change({ bakeryId, userId }, id, changes) {
      const result = await threads.updateOne({ bakeryId, userId, _id: id, expiresAt: { $gt: new Date() } }, { $set: changes })
      return result.matchedCount === 1
    },
    async label({ bakeryId, userId }, id, area) {
      await threads.updateOne({ bakeryId, userId, _id: id, areaChosen: false }, { $set: { area } })
    },
    async remove({ bakeryId, userId }, id) {
      return (await threads.deleteOne({ bakeryId, userId, _id: id })).deletedCount === 1
    },
    async removeAll({ bakeryId, userId }) {
      await threads.deleteMany({ bakeryId, userId })
    },
    async replace({ _id, bakeryId, userId, revision, pending: claimed }, next, claim) {
      const now = new Date()
      const { messages, pending, audit, lastUsedAt, expiresAt } = next
      const result = await threads.updateOne({
        _id, bakeryId, userId, revision, expiresAt: { $gt: now },
        ...(claim ? { 'pending.id': claimed?.id, 'pending.expiresAt': { $gt: now } } : {}),
      }, { $set: { messages, pending, audit, lastUsedAt, expiresAt, revision: next.revision } })
      return result.acknowledged && result.modifiedCount === 1
    },
    async openAudit(record) {
      await audit.insertOne(record)
    },
    async closeAudit({ _id, bakeryId }, outcome) {
      await audit.updateOne({ _id, bakeryId }, { $set: { outcome, updatedAt: new Date() } })
    },
    async addUsage(bakeryId, tokens) {
      const { inputTokens, cachedInputTokens, outputTokens } = tokens
      const { _id, day, expiresAt } = dayWindow(bakeryId)
      await usage.updateOne(
        { _id, bakeryId },
        { $inc: { calls: 1, costNanos: costNanos(tokens), inputTokens, cachedInputTokens, outputTokens }, $setOnInsert: { day, expiresAt } },
        { upsert: true }
      )
    },
  }
}
