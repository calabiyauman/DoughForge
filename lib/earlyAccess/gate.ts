import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { isKillSwitchSurfaceDisabled } from '@/lib/workspace/killSwitch'
import { EARLY_ACCESS_CONTACT, isContactReady, type EarlyAccessContact } from './contact'

type Env = Record<string, string | undefined>

// Who collects the requests, or null while the form is closed. The pages and the server both
// use this. It stays closed until it's turned on, people can see who to contact, and there is
// somewhere to save requests.
export function openEarlyAccess(env: Env = process.env, contact: EarlyAccessContact = EARLY_ACCESS_CONTACT): EarlyAccessContact | null {
  return env.EARLY_ACCESS_ENABLED?.trim() === 'true'
    && isContactReady(contact)
    && isWorkspaceConfigured(env)
    && !isKillSwitchSurfaceDisabled('early-access', env) ? contact : null
}

// User IDs, not emails: sign-up doesn't verify emails, so anyone could register the owner's.
export function isSiteOwner(userId: string | undefined, env: Env = process.env): boolean {
  if (!userId) return false
  return (env.DOUGHFORGE_OWNER_USER_IDS ?? '').split(/[\s,]+/).filter(Boolean).includes(userId)
}
