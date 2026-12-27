import type { Db } from 'mongodb'
import { WorkspaceSuspendedError } from '@/lib/workspace/errors'
import type { Bakery } from '@/lib/workspace/types'

// Kept apart from the user and bakery records. Ordinary saves rewrite those whole
// records, so a save already under way could otherwise lift a suspension.
export type AccountAccess = { _id: string; suspended: boolean; changedAt: Date }
export type BakeryControls = {
  _id: string
  bakeryId: string
  suspended: boolean
  changedAt: Date
  // Null or missing uses the standard budget.
  monthlyBudgetUsd?: number | null
}

export const ACCOUNT_ACCESS = 'accountAccess'
export const BAKERY_CONTROLS = 'bakeryControls'

// These fail closed: a failed read throws, and a record that doesn't plainly say
// "not suspended" counts as suspended.

export async function isAccountSuspended(db: Db, userId: string): Promise<boolean> {
  const access = await db.collection<AccountAccess>(ACCOUNT_ACCESS).findOne({ _id: userId })
  return access !== null && access.suspended !== false
}

export async function suspendedIds(db: Db, collection: typeof ACCOUNT_ACCESS | typeof BAKERY_CONTROLS, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set()
  const rows = await db.collection<{ _id: string; suspended: boolean }>(collection).find({ _id: { $in: ids } }).toArray()
  return new Set(rows.filter(row => row.suspended !== false).map(row => row._id))
}

// A suspended person is treated as signed out, whatever cookie they hold.
export async function allowedSession<T extends { user: { id: string } }>(db: Db, session: T | null): Promise<T | null> {
  if (!session?.user?.id) return null
  return await isAccountSuspended(db, session.user.id) ? null : session
}

// Every signed-in bakery page, API, assistant step and connection callback finds its
// bakery through a membership, so this is where a suspended bakery is refused.
// The first membership is the one the workspace opens. Skipping it would quietly send
// someone's next save to their other bakery, or let them set up a new one.
export async function openMemberships<T extends { bakeryId: string }>(db: Db, memberships: T[]): Promise<T[]> {
  const suspended = await suspendedIds(db, BAKERY_CONTROLS, memberships.map(({ bakeryId }) => bakeryId))
  if (memberships.length && suspended.has(memberships[0].bakeryId)) throw new WorkspaceSuspendedError()
  return memberships.filter(({ bakeryId }) => !suspended.has(bakeryId))
}

// A suspended bakery's shop and site read as switched off. Its team can't answer orders,
// so nobody should be able to place one. The owner's own settings stay as they were.
export async function publicBakery(db: Db, bakery: Bakery): Promise<Bakery> {
  if (!(await suspendedIds(db, BAKERY_CONTROLS, [bakery.id])).size) return bakery
  return { ...bakery, storefront: { ...bakery.storefront, enabled: false, siteEnabled: false } }
}

export async function setAccountSuspended(db: Db, userId: string, suspended: boolean): Promise<void> {
  await db.collection<AccountAccess>(ACCOUNT_ACCESS).updateOne(
    { _id: userId }, { $set: { suspended, changedAt: new Date() } }, { upsert: true, writeConcern: { w: 'majority' } }
  )
}

export async function setBakerySuspended(db: Db, bakeryId: string, suspended: boolean): Promise<void> {
  await db.collection<BakeryControls>(BAKERY_CONTROLS).updateOne(
    { _id: bakeryId }, { $set: { bakeryId, suspended, changedAt: new Date() } }, { upsert: true, writeConcern: { w: 'majority' } }
  )
}
