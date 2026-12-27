import { randomUUID } from 'node:crypto'
import type { Db } from 'mongodb'
import { monthlyBudgetUsd } from '@/lib/assistant/config'
import { dayWindow } from '@/lib/assistant/state'
import { providerName, type ConnectionRecord, type ConnectionStatus } from '@/lib/connections/types'
import { WorkspaceNotFoundError } from '@/lib/workspace/errors'
import type { Bakery, Membership, MembershipRole } from '@/lib/workspace/types'
import { PAGE_SIZE, people } from './accounts'
import { QUERY_MS } from './database'
import type { Auth } from './password'
import { BAKERY_CONTROLS, suspendedIds, type BakeryControls } from './suspension'

type Note = { _id: string; bakeryId: string; text: string; createdAt: Date }

const SUMMARY = { _id: 0, id: 1, name: 1, createdAt: 1, onboardingComplete: 1, 'storefront.enabled': 1, 'storefront.siteEnabled': 1, 'storefront.slug': 1 }
type Summary = Pick<Bakery, 'id' | 'name' | 'createdAt' | 'onboardingComplete'> & {
  storefront?: Partial<Pick<Bakery['storefront'], 'enabled' | 'siteEnabled' | 'slug'>>
}

export interface BakeryRow {
  id: string
  name: string
  created: string
  onboarded: boolean
  suspended: boolean
  owners: string[]
}

export async function listBakeries(auth: Auth, db: Db, search: string, page: number): Promise<{ rows: BakeryRow[]; total: number }> {
  const text = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' }
  const filter = search ? { $or: [{ name: text }, { 'storefront.slug': text }] } : {}
  const bakeries = db.collection<Summary>('bakeries')
  const [found, total] = await Promise.all([
    bakeries.find(filter, { projection: SUMMARY }).sort({ createdAt: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).maxTimeMS(QUERY_MS).toArray(),
    bakeries.countDocuments(filter, { maxTimeMS: QUERY_MS }),
  ])
  const ids = found.map(({ id }) => id)
  if (!ids.length) return { rows: [], total }
  const [suspended, owners] = await Promise.all([
    suspendedIds(db, BAKERY_CONTROLS, ids),
    db.collection<Membership>('memberships').find({ bakeryId: { $in: ids }, role: 'owner' }).toArray(),
  ])
  const names = await people(auth, owners.map(({ userId }) => userId))
  return {
    total,
    rows: found.map(({ id, name, createdAt, onboardingComplete }) => ({
      id, name, created: createdAt, onboarded: onboardingComplete, suspended: suspended.has(id),
      owners: owners.filter(({ bakeryId }) => bakeryId === id).map(({ userId }) => names.get(userId)?.email ?? 'Deleted account'),
    })),
  }
}

export interface BakeryDetail extends Omit<BakeryRow, 'owners'> {
  // Null when it's switched off or the bakery is suspended.
  shopPath: string | null
  sitePath: string | null
  members: { id: string; name: string; email: string; role: MembershipRole }[]
  connections: { name: string; status: ConnectionStatus }[]
  products: number
  orders: number
  ai: { spentUsd: number; replies: number; budgetUsd: number; ownBudget: boolean }
  notes: { id: string; text: string; createdAt: Date }[]
}

export async function requireBakery(db: Db, bakeryId: string): Promise<Summary> {
  const bakery = await db.collection<Summary>('bakeries').findOne({ id: bakeryId }, { projection: SUMMARY })
  if (!bakery) throw new WorkspaceNotFoundError('That bakery no longer exists.')
  return bakery
}

// Counts and names of services only. Orders, customers, chats and tokens are never read.
export async function bakeryDetail(auth: Auth, db: Db, bakeryId: string): Promise<BakeryDetail> {
  const bakery = await requireBakery(db, bakeryId)
  const limit = { maxTimeMS: QUERY_MS }
  const [controls, suspended, memberships, connections, products, orders, spending, notes] = await Promise.all([
    db.collection<BakeryControls>(BAKERY_CONTROLS).findOne({ _id: bakeryId }),
    suspendedIds(db, BAKERY_CONTROLS, [bakeryId]),
    db.collection<Membership>('memberships').find({ bakeryId }).sort({ createdAt: 1 }).toArray(),
    db.collection<ConnectionRecord>('bakeryConnections').find({ bakeryId }, { projection: { _id: 0, provider: 1, status: 1 } }).toArray(),
    db.collection('catalog').countDocuments({ bakeryId }, limit),
    db.collection('requests').countDocuments({ bakeryId }, limit),
    aiSpending(db, bakeryId),
    db.collection<Note>('bakeryNotes').find({ bakeryId }).sort({ createdAt: -1 }).toArray(),
  ])
  const names = await people(auth, memberships.map(({ userId }) => userId))
  const isSuspended = suspended.has(bakeryId)
  const { enabled, siteEnabled, slug } = bakery.storefront ?? {}
  return {
    id: bakery.id, name: bakery.name, created: bakery.createdAt, onboarded: bakery.onboardingComplete, suspended: isSuspended,
    shopPath: enabled && slug && !isSuspended ? `/shop/${slug}` : null,
    sitePath: siteEnabled && slug && !isSuspended ? `/site/${slug}` : null,
    members: memberships.map(({ userId, role }) => ({ id: userId, role, ...(names.get(userId) ?? { name: 'Deleted account', email: '' }) })),
    connections: connections.map(({ provider, status }) => ({ name: providerName(provider), status })),
    products, orders,
    ai: {
      spentUsd: spending[0]?.spentUsd ?? 0, replies: spending[0]?.replies ?? 0,
      budgetUsd: controls?.monthlyBudgetUsd ?? monthlyBudgetUsd(), ownBudget: controls?.monthlyBudgetUsd != null,
    },
    notes: notes.map(({ _id, text, createdAt }) => ({ id: _id, text, createdAt })),
  }
}

// This UTC month's estimated assistant cost, for one bakery or for each bakery that used it.
export async function aiSpending(db: Db, bakeryId?: string): Promise<{ bakeryId: string; spentUsd: number; replies: number }[]> {
  const rows = await db.collection('assistantUsage').aggregate<{ _id: string; nanos: number; calls: number }>([
    { $match: { day: { $gte: dayWindow('').monthStart }, ...(bakeryId && { bakeryId }) } },
    { $group: { _id: '$bakeryId', nanos: { $sum: '$costNanos' }, calls: { $sum: '$calls' } } },
  ], { maxTimeMS: QUERY_MS }).toArray()
  return rows.map(({ _id, nanos, calls }) => ({ bakeryId: _id, spentUsd: nanos / 1e9, replies: calls }))
}

export async function addNote(db: Db, bakeryId: string, text: string): Promise<void> {
  await db.collection<Note>('bakeryNotes').insertOne({ _id: randomUUID(), bakeryId, text, createdAt: new Date() })
}

export async function deleteNote(db: Db, bakeryId: string, noteId: string): Promise<void> {
  await db.collection<Note>('bakeryNotes').deleteOne({ _id: noteId, bakeryId })
}
