import type { MemoryWorkspaceStore } from '@/lib/workspace/memoryStore'
import type { Area } from '@/lib/workspace/areas'
import { MAX_SAVED_CHATS } from './chats'
import { DEFAULT_MONTHLY_BUDGET_USD } from './config'
import { costNanos, isPriced, withinBudget } from './cost'
import {
  dayWindow, MEMBER_LIMITS, summarize, type AssistantState, type AssistantUsage, type AuditOutcome, type AuditRecord,
  type Owner, type Thread, type TokenUsage, type TurnResult,
} from './state'

// Test counterpart of createAssistantState. Pass the workspace store so deleting
// or restoring a bakery clears its assistant records too.
export class MemoryAssistantState implements AssistantState {
  rows = new Map<string, Thread>()
  audit = new Map<string, AuditRecord>()
  usage = new Map<string, AssistantUsage>()
  // A bakery's own monthly budget, as lib/admin/budget.ts reads it. Null means the standard one.
  bakeryBudget: (bakeryId: string) => Promise<number | null> = async () => null
  private limits = new Map<string, { bakeryId: string; count: number }>()

  constructor(store?: MemoryWorkspaceStore, private readonly bakeryDailyTurns = Infinity, private readonly budgetUsd = DEFAULT_MONTHLY_BUDGET_USD) {
    store?.onTenantPurge.push(bakeryId => {
      for (const records of [this.rows, this.audit, this.usage, this.limits] as Array<Map<string, { bakeryId: string }>>) {
        for (const [key, record] of records) if (record.bakeryId === bakeryId) records.delete(key)
      }
    })
  }

  private count(key: string, bakeryId: string): number {
    const count = (this.limits.get(key)?.count ?? 0) + 1
    this.limits.set(key, { bakeryId, count })
    return count
  }

  async takeTurn({ scope, bakeryId }: Owner): Promise<TurnResult> {
    if (!isPriced()) return 'unpriced'
    for (const { duration, maximum, result } of MEMBER_LIMITS) {
      if (this.count(`${scope}:${duration}`, bakeryId) > maximum) return result
    }
    const { monthStart } = dayWindow(bakeryId)
    const month = [...this.usage.values()].filter(row => row.bakeryId === bakeryId && row.day >= monthStart)
    let budget: number
    try { budget = await this.bakeryBudget(bakeryId) ?? this.budgetUsd } catch { return 'budget-unknown' }
    if (!withinBudget(month, budget)) return 'bakery-month'
    return this.count(`bakery:${bakeryId}`, bakeryId) > this.bakeryDailyTurns ? 'bakery-day' : 'ok'
  }

  async create(thread: Thread) { this.rows.set(thread._id, structuredClone(thread)) }

  private own({ bakeryId, userId }: Owner, id: string) {
    const row = this.rows.get(id)
    return row && row.bakeryId === bakeryId && row.userId === userId && row.expiresAt.getTime() > Date.now() ? row : null
  }

  async load(owner: Owner, id: string) { return structuredClone(this.own(owner, id)) }

  async list(owner: Owner) {
    return [...this.rows.values()].filter(row => row.lastUsedAt && this.own(owner, row._id))
      .sort((a, b) => b.lastUsedAt!.getTime() - a.lastUsedAt!.getTime()).slice(0, MAX_SAVED_CHATS).map(summarize)
  }

  async change(owner: Owner, id: string, changes: Parameters<AssistantState['change']>[2]) {
    const row = this.own(owner, id)
    if (row) this.rows.set(id, { ...row, ...changes })
    return !!row
  }

  async label(owner: Owner, id: string, area: Area) {
    const row = this.own(owner, id)
    if (row && !row.areaChosen) this.rows.set(id, { ...row, area })
  }

  async remove(owner: Owner, id: string) { return !!this.own(owner, id) && this.rows.delete(id) }

  async removeAll({ bakeryId, userId }: Owner) {
    for (const [id, row] of this.rows) if (row.bakeryId === bakeryId && row.userId === userId) this.rows.delete(id)
  }

  async replace(current: Thread, next: Thread, claim: boolean) {
    const row = this.rows.get(current._id)
    if (!row || row.revision !== current.revision || row.expiresAt.getTime() <= Date.now() ||
        (claim && (!row.pending || row.pending.expiresAt.getTime() <= Date.now()))) return false
    const { messages, pending, audit, lastUsedAt, expiresAt, revision } = structuredClone(next)
    this.rows.set(row._id, { ...row, messages, pending, audit, lastUsedAt, expiresAt, revision })
    return true
  }

  async openAudit(record: AuditRecord) {
    if (this.audit.has(record._id)) throw new Error('This decision is already recorded.')
    this.audit.set(record._id, structuredClone(record))
  }

  async closeAudit({ _id, bakeryId }: AuditRecord, outcome: AuditOutcome) {
    const record = this.audit.get(_id)
    if (record?.bakeryId === bakeryId) this.audit.set(_id, { ...record, outcome, updatedAt: new Date() })
  }

  async addUsage(bakeryId: string, tokens: TokenUsage) {
    const { day, _id, expiresAt } = dayWindow(bakeryId)
    const row = this.usage.get(_id) ?? { _id, bakeryId, day, expiresAt, calls: 0, costNanos: 0, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 }
    this.usage.set(_id, {
      ...row, calls: row.calls + 1, costNanos: row.costNanos + costNanos(tokens), inputTokens: row.inputTokens + tokens.inputTokens,
      cachedInputTokens: row.cachedInputTokens + tokens.cachedInputTokens, outputTokens: row.outputTokens + tokens.outputTokens,
    })
  }
}
