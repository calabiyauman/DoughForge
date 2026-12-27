import type { Db } from 'mongodb'
import type { InboxFailure, SendOutcome, SendState } from './types'

// One record per email the owner tries to send, so the same one can't go out twice.
// It holds a random ID, the result and times. Never an address, a subject or any text.
type SendRecord = {
  _id: string
  state: SendState | 'sending'
  failure: InboxFailure | null
  attempt: number
  updatedAt: Date
  expiresAt: Date
}
type Counter = { _id: string; count: number; expiresAt: Date }

export interface InboxSends {
  // Starts a try, or says how the earlier one went. Only an unknown result can be tried again, and only when asked.
  begin(sendId: string, retry: boolean): Promise<{ attempt: number } | { earlier: SendOutcome }>
  finish(sendId: string, attempt: number, outcome: SendOutcome): Promise<void>
  takeTurn(): Promise<boolean>
}

const HOUR = 3_600_000
const DAY = 24 * HOUR
const HOURLY = 20
// Half of the free plan's 100 a day, which received emails and order emails also use.
const DAILY = 50
const KEPT_FOR = 7 * DAY
// Longer than a send can run. After this, a try that never reported back was cut off.
const CUT_OFF = 90_000

function isDuplicate(error: unknown): boolean {
  return (error as { code?: number })?.code === 11000
}

export async function ensureInboxIndexes(db: Db) {
  await Promise.all(['adminInboxSends', 'adminInboxLimits'].map((name) =>
    db.collection(name).createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })))
}

export function mongoInboxSends(db: Db, now = () => new Date()): InboxSends {
  const sends = db.collection<SendRecord>('adminInboxSends')
  const limits = db.collection<Counter>('adminInboxLimits')

  // Counted in the database, so every server instance shares one limit.
  async function count(name: string, duration: number): Promise<number> {
    const end = (Math.floor(now().getTime() / duration) + 1) * duration
    const add = () => limits.findOneAndUpdate(
      { _id: `${name}:${end}` }, { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(end) } }, { upsert: true, returnDocument: 'after' }
    )
    // Two first sends can both try to add the counter. The loser finds it on the second try.
    const counter = await add().catch((error) => {
      if (!isDuplicate(error)) throw error
      return add()
    })
    return counter?.count ?? Infinity
  }

  return {
    async begin(sendId, retry) {
      const time = now()
      try {
        await sends.insertOne(
          { _id: sendId, state: 'sending', failure: null, attempt: 1, updatedAt: time, expiresAt: new Date(time.getTime() + KEPT_FOR) },
          { writeConcern: { w: 'majority' } }
        )
        return { attempt: 1 }
      } catch (error) {
        if (!isDuplicate(error)) throw error
      }
      const record = await sends.findOne({ _id: sendId })
      if (!record) throw new Error('The send record disappeared.')
      const { state, failure, attempt, updatedAt } = record
      const running = state === 'sending' && time.getTime() - updatedAt.getTime() < CUT_OFF
      if (retry && !running && (state === 'unknown' || state === 'sending')) {
        const claimed = await sends.updateOne(
          { _id: sendId, attempt, state }, { $set: { state: 'sending', attempt: attempt + 1, updatedAt: time } }, { writeConcern: { w: 'majority' } }
        )
        if (claimed.matchedCount === 1) return { attempt: attempt + 1 }
      }
      return { earlier: state === 'sending' ? { state: 'unknown', failure: null } : { state, failure } }
    },
    async finish(sendId, attempt, { state, failure }) {
      await sends.updateOne({ _id: sendId, attempt }, { $set: { state, failure, updatedAt: now() } })
    },
    async takeTurn() {
      return await count('hour', HOUR) <= HOURLY && await count('day', DAY) <= DAILY
    },
  }
}
