import { randomUUID } from 'node:crypto'
import type { Db } from 'mongodb'
import { DEMO_ADMIN_ACTIONS } from '@/lib/demoBooking/adminActions'
import { QUERY_MS } from './database'

export const AUDIT_MONTHS = 24
export const AUDIT_PAGE = 50

export const ADMIN_ACTIONS = [
  'suspend-account', 'reactivate-account', 'sign-out-account',
  'suspend-bakery', 'reactivate-bakery', 'set-bakery-budget', 'add-bakery-note', 'delete-bakery-note',
  'invite-person', 'remove-invite', 'create-invite', 'decline-request', 'reopen-request',
  'delete-request', 'stop-marketing', 'send-welcome', 'export-marketing-list',
  ...DEMO_ADMIN_ACTIONS,
] as const
export type AdminActionName = (typeof ADMIN_ACTIONS)[number]
export type TargetType = 'account' | 'bakery' | 'request' | 'list' | 'demo'

// IDs only. Names and emails are looked up when the log is shown, so deleting them
// elsewhere removes them here too.
type AuditEntry = {
  _id: string
  actionId: string
  phase: 'started' | 'done' | 'failed'
  actorId: string
  action: AdminActionName
  targetType: TargetType
  targetId: string
  reason: string
  detail: string
  at: Date
  expiresAt: Date
}

export type AuditTarget = Pick<AuditEntry, 'actorId' | 'action' | 'targetType' | 'targetId' | 'reason' | 'detail'>
export type AuditRow = AuditTarget & { id: string; at: Date; outcome: 'done' | 'failed' | 'unknown' }

// Entries are only ever added. The first is saved before the change, so nothing can
// happen without a record of it.
export async function audited<T>(db: Db, target: AuditTarget, change: () => Promise<T>): Promise<T> {
  const entries = db.collection<AuditEntry>('adminAudit')
  const actionId = randomUUID()
  const add = async (phase: AuditEntry['phase']) => {
    const at = new Date()
    const expiresAt = new Date(at)
    expiresAt.setUTCMonth(expiresAt.getUTCMonth() + AUDIT_MONTHS)
    await entries.insertOne({ _id: randomUUID(), actionId, phase, ...target, at, expiresAt }, { writeConcern: { w: 'majority' } })
  }
  const addOutcome = (phase: 'done' | 'failed') =>
    add(phase).catch(() => console.error('An admin action finished, but its outcome was not recorded.'))

  await add('started')
  try {
    const result = await change()
    await addOutcome('done')
    return result
  } catch (error) {
    await addOutcome('failed')
    throw error
  }
}

export async function auditLog(db: Db, page: number): Promise<{ rows: AuditRow[]; total: number }> {
  const entries = db.collection<AuditEntry>('adminAudit')
  const [started, total] = await Promise.all([
    entries.find({ phase: 'started' }).sort({ at: -1 }).skip((page - 1) * AUDIT_PAGE).limit(AUDIT_PAGE).maxTimeMS(QUERY_MS).toArray(),
    entries.countDocuments({ phase: 'started' }, { maxTimeMS: QUERY_MS }),
  ])
  const finished = await entries.find({ actionId: { $in: started.map(({ actionId }) => actionId) }, phase: { $ne: 'started' } }).toArray()
  const outcomes = new Map(finished.map(({ actionId, phase }) => [actionId, phase]))
  return {
    total,
    rows: started.map(({ actionId, actorId, action, targetType, targetId, reason, detail, at }) => {
      const outcome = outcomes.get(actionId)
      return { id: actionId, actorId, action, targetType, targetId, reason, detail, at, outcome: outcome === 'done' || outcome === 'failed' ? outcome : 'unknown' }
    }),
  }
}

export function actionLabel(action: AdminActionName): string {
  switch (action) {
    case 'suspend-account': return 'Suspended account'
    case 'reactivate-account': return 'Reactivated account'
    case 'sign-out-account': return 'Signed out everywhere'
    case 'suspend-bakery': return 'Suspended bakery'
    case 'reactivate-bakery': return 'Reactivated bakery'
    case 'set-bakery-budget': return 'Changed AI budget'
    case 'add-bakery-note': return 'Added a note'
    case 'delete-bakery-note': return 'Deleted a note'
    case 'invite-person': return 'Invited someone'
    case 'remove-invite': return 'Removed an invite'
    case 'create-invite': return 'Created an invite link'
    case 'decline-request': return 'Declined a request'
    case 'reopen-request': return 'Set a request back to new'
    case 'delete-request': return 'Deleted a request'
    case 'stop-marketing': return 'Unsubscribed someone'
    case 'send-welcome': return 'Sent an early access confirmation'
    case 'export-marketing-list': return 'Downloaded the marketing list'
    case 'save-demo-settings': return 'Changed demo settings'
    case 'set-demo-time': return 'Set a demo time'
    case 'cancel-demo': return 'Cancelled or closed a demo'
    case 'finish-demo': return 'Marked a demo done or no-show'
    case 'note-demo': return 'Changed a demo note'
    default: {
      const exhaustive: never = action
      return exhaustive
    }
  }
}
