import type { Db } from 'mongodb'
import { isSiteOwner } from '@/lib/earlyAccess/gate'
import { WorkspaceNotFoundError, WorkspaceValidationError } from '@/lib/workspace/errors'
import type { Membership, MembershipRole } from '@/lib/workspace/types'
import type { Auth } from './password'
import { ACCOUNT_ACCESS, setAccountSuspended, suspendedIds } from './suspension'

export const PAGE_SIZE = 25
const DAY = 86_400_000

export interface AccountRow {
  id: string
  name: string
  email: string
  joined: Date
  // Better Auth updates a session about once a day. Null when the person has no sessions left.
  lastActive: Date | null
  suspended: boolean
  siteOwner: boolean
  bakeries: { id: string; name: string; role: MembershipRole }[]
}

export async function listAccounts(auth: Auth, db: Db, search: string, page: number): Promise<{ rows: AccountRow[]; total: number }> {
  const { internalAdapter, adapter } = await auth.$context
  const where = search ? (['email', 'name'] as const).map(field => ({
    field, value: search, operator: 'contains' as const, connector: 'OR' as const, mode: 'insensitive' as const,
  })) : undefined
  const [users, total] = await Promise.all([
    internalAdapter.listUsers(PAGE_SIZE, (page - 1) * PAGE_SIZE, { field: 'createdAt', direction: 'desc' }, where),
    internalAdapter.countTotalUsers(where),
  ])
  const ids = users.map(({ id }) => id)
  if (!ids.length) return { rows: [], total }
  const [sessions, suspended, memberships] = await Promise.all([
    adapter.findMany<{ userId: string; updatedAt: Date }>({
      model: 'session', where: [{ field: 'userId', operator: 'in', value: ids }], sortBy: { field: 'updatedAt', direction: 'desc' }, limit: 1_000,
    }),
    suspendedIds(db, ACCOUNT_ACCESS, ids),
    db.collection<Membership>('memberships').find({ userId: { $in: ids } }).toArray(),
  ])
  const names = await bakeryNames(db, memberships.map(({ bakeryId }) => bakeryId))
  return {
    total,
    rows: users.map(({ id, name, email, createdAt }) => ({
      id, name, email, joined: createdAt,
      lastActive: sessions.find(({ userId }) => userId === id)?.updatedAt ?? null,
      suspended: suspended.has(id),
      siteOwner: isSiteOwner(id),
      bakeries: memberships.filter(({ userId }) => userId === id)
        .map(({ bakeryId, role }) => ({ id: bakeryId, name: names.get(bakeryId) ?? 'Unknown bakery', role })),
    })),
  }
}

export async function bakeryNames(db: Db, ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map()
  const rows = await db.collection<{ id: string; name: string }>('bakeries')
    .find({ id: { $in: [...new Set(ids)] } }, { projection: { _id: 0, id: 1, name: 1 } }).toArray()
  return new Map(rows.map(({ id, name }) => [id, name]))
}

export async function people(auth: Auth, ids: string[]): Promise<Map<string, { name: string; email: string }>> {
  if (!ids.length) return new Map()
  const { internalAdapter } = await auth.$context
  const unique = [...new Set(ids)]
  const users = await internalAdapter.listUsers(unique.length, 0, undefined, [{ field: 'id', operator: 'in', value: unique }])
  return new Map(users.map(({ id, name, email }) => [id, { name, email }]))
}

export async function accountCounts(auth: Auth, now = Date.now()) {
  const { internalAdapter, adapter } = await auth.$context
  const weekAgo = new Date(now - 7 * DAY)
  const [total, newThisWeek, sessions] = await Promise.all([
    internalAdapter.countTotalUsers(),
    internalAdapter.countTotalUsers([{ field: 'createdAt', operator: 'gte', value: weekAgo }]),
    adapter.findMany<{ userId: string }>({
      model: 'session', where: [{ field: 'updatedAt', operator: 'gte', value: weekAgo }], select: ['userId'], limit: 10_000,
    }),
  ])
  return { total, newThisWeek, activeThisWeek: new Set(sessions.map(({ userId }) => userId)).size }
}

export async function requireAccount(auth: Auth, userId: string) {
  const user = await (await auth.$context).internalAdapter.findUserById(userId)
  if (!user) throw new WorkspaceNotFoundError('That account no longer exists.')
  return user
}

export function refuseOwnerSuspension(actorId: string, userId: string, env: Record<string, string | undefined>) {
  if (userId === actorId) throw new WorkspaceValidationError(['You can’t suspend your own account.'])
  if (isSiteOwner(userId, env)) throw new WorkspaceValidationError(['This person is a site owner. Remove their ID from DOUGHFORGE_OWNER_USER_IDS first.'])
}

export async function suspendAccount(auth: Auth, db: Db, userId: string): Promise<void> {
  // The block comes first. From here every request is refused, even if removing sessions fails.
  await setAccountSuspended(db, userId, true)
  await signOutEverywhere(auth, userId)
}

export async function signOutEverywhere(auth: Auth, userId: string): Promise<void> {
  await (await auth.$context).internalAdapter.deleteUserSessions(userId)
}
