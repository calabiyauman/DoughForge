import { createHash } from 'node:crypto'
import { assertMembershipAction } from '@/lib/workspace/authorization'
import { WorkspaceAuthError, WorkspaceForbiddenError } from '@/lib/workspace/errors'
import type { WorkspaceStore } from '@/lib/workspace/store'
import { MEMBERSHIP_ROLES, type Membership, type WorkspaceActor } from '@/lib/workspace/types'
import type { ToolContext } from './tools'

// An account-change guard, not an authorization token. Always verify the session independently.
export function assistantScope({ id, userId, bakeryId, role, createdAt }: Membership): string {
  return createHash('sha256').update(JSON.stringify([id, userId, bakeryId, role, createdAt])).digest('hex')
}

export async function resolveContext(
  store: WorkspaceStore, actor: WorkspaceActor | null, expected: string | null
): Promise<ToolContext> {
  if (!actor?.userId) throw new WorkspaceAuthError()
  const [active] = await store.findMembershipsByUser(actor.userId)
  if (!active?.bakeryId || !expected) throw new WorkspaceForbiddenError()
  const membership = assertMembershipAction(
    await store.findMembership(actor.userId, active.bakeryId), active.bakeryId, 'read-bakery'
  )
  if (!MEMBERSHIP_ROLES.includes(membership.role) || membership.userId !== actor.userId ||
      assistantScope(membership) !== expected) {
    throw new WorkspaceForbiddenError()
  }
  const bakery = await store.getBakery(membership.bakeryId)
  if (!bakery?.onboardingComplete || bakery.id !== membership.bakeryId) throw new WorkspaceForbiddenError()
  return { store, actor, membership: { ...membership } }
}
