import { roleAllows } from '@/lib/workspace/authorization'
import type { WorkspaceStore } from '@/lib/workspace/store'
import { MEMBERSHIP_ROLES, type WorkspaceActor } from '@/lib/workspace/types'
import { assistantAvailability } from './config'
import type { Creative } from './creative'
import { assistantScope } from './scope'
import { suggestionsFor, type Suggestion } from './suggestions'
import { assistantTools } from './tools'

// Only for listing which tools are offered.
const OFFERED = {} as Creative

// Everything the browser needs to show the assistant. The API checks access again on every request.
export type AssistantView =
  | { state: 'ready'; scope: string; domainKey: string; suggestions: Suggestion[] }
  | { state: 'not-set-up'; owner: boolean }
  | { state: 'paused' }

export type AssistantAccess =
  | { allowed: true; view: AssistantView }
  | { allowed: false; reason: 'no-membership' | 'no-access' | 'onboarding' }

// Used by the assistant page and the button on every other workspace page. It reads one
// membership and one bakery, never the bakery's orders or sales.
export async function assistantAccess(
  store: WorkspaceStore, actor: WorkspaceActor, env: Record<string, string | undefined> = process.env
): Promise<AssistantAccess> {
  // The same default membership the workspace uses.
  const [membership] = await store.findMembershipsByUser(actor.userId)
  if (!membership) return { allowed: false, reason: 'no-membership' }
  if (membership.userId !== actor.userId || !MEMBERSHIP_ROLES.includes(membership.role)
      || !roleAllows(membership.role, 'read-bakery')) return { allowed: false, reason: 'no-access' }
  const bakery = await store.getBakery(membership.bakeryId)
  if (!bakery?.onboardingComplete || bakery.id !== membership.bakeryId) return { allowed: false, reason: 'onboarding' }

  const availability = assistantAvailability(env)
  switch (availability.state) {
    case 'ready': return {
      allowed: true,
      view: {
        state: 'ready', scope: assistantScope(membership), domainKey: availability.domainKey,
        suggestions: suggestionsFor(assistantTools({ store, actor, membership, creative: OFFERED }).map(({ name }) => name)),
      },
    }
    case 'not-set-up': return { allowed: true, view: { state: 'not-set-up', owner: membership.role === 'owner' } }
    case 'paused': return { allowed: true, view: { state: 'paused' } }
    default: {
      const exhaustive: never = availability
      return exhaustive
    }
  }
}
