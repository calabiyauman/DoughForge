import { WorkspaceForbiddenError } from '@/lib/workspace/errors'
import type { Membership, MembershipRole } from '@/lib/workspace/types'

export type WorkspaceAction =
  | 'read-bakery'
  | 'update-bakery'
  | 'update-locations'
  | 'read-campaigns'
  | 'write-campaigns'

const ROLE_ACTIONS: Record<MembershipRole, readonly WorkspaceAction[]> = {
  owner: ['read-bakery', 'update-bakery', 'update-locations', 'read-campaigns', 'write-campaigns'],
  manager: ['read-bakery', 'update-bakery', 'update-locations', 'read-campaigns', 'write-campaigns'],
  employee: ['read-bakery', 'read-campaigns', 'write-campaigns'],
}

export function roleAllows(role: MembershipRole, action: WorkspaceAction): boolean {
  switch (role) {
    case 'owner':
    case 'manager':
    case 'employee':
      return ROLE_ACTIONS[role].includes(action)
    default: {
      const exhaustive: never = role
      return exhaustive
    }
  }
}

export function assertMembershipAction(membership: Membership | null, bakeryId: string, action: WorkspaceAction): Membership {
  if (!membership || membership.bakeryId !== bakeryId) {
    throw new WorkspaceForbiddenError()
  }
  if (!roleAllows(membership.role, action)) {
    throw new WorkspaceForbiddenError('Your bakery role cannot perform that action.')
  }
  return membership
}
