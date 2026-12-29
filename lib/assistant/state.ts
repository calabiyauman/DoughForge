import { randomUUID } from 'node:crypto'
import type { Area } from '@/lib/workspace/areas'
import { WorkspaceError } from '@/lib/workspace/errors'
import type { Membership, MembershipRole } from '@/lib/workspace/types'
import { CHAT_RETENTION_MONTHS, titleFrom, type ChatSummary, type PastChange } from './chats'
import type { ChatImage, ProductPlan } from './creative'
import { assistantScope } from './scope'
import type { Proposal } from './tools'

// How long decisions and token totals are kept. The one place to change it;
// records already saved keep the date they were given (see extendEarlyAudits).
export const ASSISTANT_RETENTION_MONTHS = 24

// A chat belongs to one person in one bakery. The scope also covers their role, so it
// limits messages and proposed changes, not who can read the chat.
export type Owner = { bakeryId: string; userId: string; scope: string }
export type Message = { id: string; role: 'user' | 'assistant'; text: string; createdAt: string; image?: ChatImage; plan?: ProductPlan }
type Pending = { id: string; scope: string; expiresAt: Date; proposal: Proposal }
type ThreadDecision = {
  id: string
  kind: string
  summary: string
  at: Date
  result: 'claimed' | 'applied' | 'failed' | 'uncertain' | 'dismissed' | 'expired'
}

// One private saved chat. Only the person who wrote it can read it. Never include it in the
// shared WorkspaceSnapshot or a bakery backup.
export type Thread = {
  _id: string
  bakeryId: string
  userId: string
  title: string
  area: Area
  areaChosen: boolean
  pinned: boolean
  revision: number
  createdAt: Date
  // Null until the first answer. Until then the chat isn't listed and soon expires.
  lastUsedAt: Date | null
  expiresAt: Date
  messages: Message[]
  pending: Pending | null
  audit: ThreadDecision[]
}

export type TurnResult = 'ok' | 'member-window' | 'member-day' | 'bakery-day' | 'bakery-month' | 'budget-unknown' | 'unpriced'
export const MEMBER_LIMITS = [
  { duration: 300_000, maximum: 8, result: 'member-window' },
  { duration: 86_400_000, maximum: 80, result: 'member-day' },
] as const

export function limitMessage(result: Exclude<TurnResult, 'ok'>): string {
  switch (result) {
    case 'member-window': return 'You’ve sent a lot of messages. Wait about five minutes, then try again.'
    case 'member-day': return 'You’ve reached your assistant limit for today. It resets at midnight UTC.'
    case 'bakery-month': return 'Your bakery has used its assistant budget for this month. It resets on the 1st at midnight UTC. Everything else in your workspace still works.'
    case 'budget-unknown': return 'The assistant is paused because your bakery’s AI budget can’t be checked right now. Nothing was sent. Try again in a few minutes. Everything else in your workspace still works.'
    case 'unpriced': return 'The assistant is paused because its cost can’t be estimated right now. Everything else in your workspace still works.'
    case 'bakery-day': return 'Your bakery has reached its shared assistant limit for today. It resets at midnight UTC. Everything else in your workspace still works.'
    default: {
      const exhaustive: never = result
      return exhaustive
    }
  }
}

// confirming: claimed, and the outcome was never recorded. uncertain: the save
// failed in a way that may have changed something. Both need a look at the record.
export type AuditOutcome = 'confirming' | 'confirmed' | 'declined' | 'failed' | 'uncertain'

// Kept separately from the chat. Never add chat text, arguments, previews or
// anything about a customer. The summary holds only our own words and saved
// product or ingredient names.
export type AuditRecord = {
  _id: string
  bakeryId: string
  userId: string
  role: MembershipRole
  action: string
  targetId: string | null
  summary: string
  outcome: AuditOutcome
  createdAt: Date
  updatedAt: Date
  expiresAt: Date
}

export type TokenUsage = { inputTokens: number; cachedInputTokens: number; outputTokens: number; extraNanos?: number }
export type AssistantUsage = TokenUsage & { _id: string; bakeryId: string; day: string; calls: number; costNanos: number; expiresAt: Date }

export function retainedUntil(from: Date): Date {
  const until = new Date(from)
  until.setUTCMonth(until.getUTCMonth() + ASSISTANT_RETENTION_MONTHS)
  return until
}

export function auditRecord(
  { userId, bakeryId, role }: Membership, id: string, { kind, targetId, summary }: Proposal, outcome: AuditOutcome
): AuditRecord {
  const now = new Date()
  return {
    _id: id, bakeryId, userId, role, action: kind, targetId, summary, outcome,
    createdAt: now, updatedAt: now, expiresAt: retainedUntil(now),
  }
}

export function dayWindow(bakeryId: string) {
  const now = new Date()
  const day = now.toISOString().slice(0, 10)
  return { day, monthStart: `${day.slice(0, 7)}-01`, _id: `${bakeryId}:${day}`, expiresAt: retainedUntil(now) }
}

export interface AssistantState {
  takeTurn(owner: Owner): Promise<TurnResult>
  create(thread: Thread): Promise<void>
  load(owner: Owner, id: string): Promise<Thread | null>
  // This person's chats that have an answer, most recently used first.
  list(owner: Owner): Promise<ChatSummary[]>
  // Title, area and pin don't change the revision, so renaming never interrupts an answer.
  change(owner: Owner, id: string, changes: Partial<Pick<Thread, 'title' | 'area' | 'areaChosen' | 'pinned'>>): Promise<boolean>
  // Sets the area only while the person hasn't chosen one.
  label(owner: Owner, id: string, area: Area): Promise<void>
  remove(owner: Owner, id: string): Promise<boolean>
  removeAll(owner: Owner): Promise<void>
  // Save the conversation only over the exact revision we read; check pending expiry at claim time.
  replace(current: Thread, next: Thread, claim: boolean): Promise<boolean>
  openAudit(record: AuditRecord): Promise<void>
  closeAudit(record: AuditRecord, outcome: AuditOutcome): Promise<void>
  addUsage(bakeryId: string, tokens: TokenUsage): Promise<void>
}

export function ownerOf(membership: Membership): Owner {
  return { userId: membership.userId, bakeryId: membership.bakeryId, scope: assistantScope(membership) }
}

export function newThread({ bakeryId, userId }: Owner, firstMessage = 'New chat', area: Area = 'general'): Thread {
  return {
    bakeryId, userId, _id: `thr_${randomUUID()}`, title: titleFrom(firstMessage), area, areaChosen: false, pinned: false,
    revision: 0, createdAt: new Date(), lastUsedAt: null, expiresAt: new Date(Date.now() + 30 * 60_000),
    messages: [], pending: null, audit: [],
  }
}

export function keptUntil(lastUsed: Date): Date {
  const until = new Date(lastUsed)
  until.setUTCMonth(until.getUTCMonth() + CHAT_RETENTION_MONTHS)
  return until
}

export function message(role: Message['role'], text: string): Message {
  return { role, text, id: `msg_${randomUUID()}`, createdAt: new Date().toISOString() }
}

// Short-lived however long the chat is kept, and only for the role it was made under.
export function pendingAction(proposal: Proposal, scope: string): Pending {
  return { id: randomUUID(), scope, expiresAt: new Date(Date.now() + 5 * 60_000), proposal }
}

export function livePending({ pending }: Thread, scope: string): Pending | null {
  return pending && pending.scope === scope && pending.expiresAt.getTime() > Date.now() ? pending : null
}

// A confirmation takes seconds. After this its outcome was lost, and the chat can go on.
const CONFIRMING_MS = 60_000
export function isConfirming({ audit }: Thread): boolean {
  return audit.some(({ result, at }) => result === 'claimed' && Date.now() - at.getTime() < CONFIRMING_MS)
}

const MAX_DECISIONS = 50 // The full record is in assistantAudit.
export function withDecision({ audit }: Thread, decision: ThreadDecision): ThreadDecision[] {
  return [...audit, decision].slice(-MAX_DECISIONS)
}

// The next message replaces an unanswered proposal. Keep a line about it, never its contents.
export function retirePending(thread: Thread): ThreadDecision[] {
  if (!thread.pending) return thread.audit
  const { id, proposal } = thread.pending
  return withDecision(thread, { id, kind: proposal.kind, summary: proposal.summary, at: new Date(), result: 'expired' })
}

function outcomeOf(result: ThreadDecision['result']): PastChange['outcome'] {
  switch (result) {
    case 'applied': return 'saved'
    case 'dismissed': return 'dismissed'
    case 'failed': return 'not-saved'
    case 'expired': return 'expired'
    case 'claimed':
    case 'uncertain': return 'check'
    default: {
      const exhaustive: never = result
      return exhaustive
    }
  }
}

// What happened to earlier proposals. Nothing here can be confirmed.
export function pastChanges(thread: Thread, scope: string): PastChange[] {
  const past = thread.pending && !livePending(thread, scope) ? retirePending(thread) : thread.audit
  return past.map(({ id, summary, at, result }) => ({ id, summary, at: at.toISOString(), outcome: outcomeOf(result) }))
}

export function summarize({ _id, title, area, areaChosen, pinned, lastUsedAt, createdAt }: Thread): ChatSummary {
  return { id: _id, title, area, areaChosen, pinned, lastUsedAt: (lastUsedAt ?? createdAt).toISOString() }
}

export async function advance(
  state: AssistantState, current: Thread,
  changes: Partial<Pick<Thread, 'messages' | 'pending' | 'audit'>>, claim = false
) {
  const now = new Date()
  const next = {
    ...current, ...changes, revision: current.revision + 1,
    ...(changes.messages && { lastUsedAt: now, expiresAt: keptUntil(now) }),
  }
  if (!await state.replace(current, next, claim)) {
    throw new WorkspaceError(409, 'assistant_conflict', 'This chat was changed or deleted in another window.')
  }
  return next
}
