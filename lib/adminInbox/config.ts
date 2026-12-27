import { isEmailAddress } from '@/lib/orderEmail/config'
import { isKillSwitchSurfaceDisabled } from '@/lib/workspace/killSwitch'

type Env = Record<string, string | undefined>

export type AdminInboxConfig =
  | { state: 'ready'; apiKey: string; address: string }
  | { state: 'off' }
  // The settings that are missing or can't be right. Names only, never values.
  | { state: 'incomplete'; settings: string[] }

// The characters Resend allows before the "@" of an inbox address.
const INBOX_NAME = /^[a-z0-9._%-]+@/

export function adminInboxConfig(env: Env = process.env): AdminInboxConfig {
  if (isKillSwitchSurfaceDisabled('admin-inbox', env)) return { state: 'off' }
  const apiKey = env.ADMIN_INBOX_API_KEY?.trim() ?? ''
  const address = env.ADMIN_INBOX_ADDRESS?.trim().toLowerCase() ?? ''
  const settings: string[] = []
  if (!/^[\x21-\x7e]{8,200}$/.test(apiKey)) settings.push('ADMIN_INBOX_API_KEY')
  if (!isEmailAddress(address) || !INBOX_NAME.test(address)) settings.push('ADMIN_INBOX_ADDRESS')
  return settings.length ? { state: 'incomplete', settings } : { state: 'ready', apiKey, address }
}
