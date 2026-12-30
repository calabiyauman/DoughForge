import { isKillSwitchSurfaceDisabled } from '@/lib/workspace/killSwitch'

type Env = Record<string, string | undefined>

export const DEFAULT_DAILY_EMAILS = 100

const address = String.raw`[a-z0-9.!#$%&'*+/=?^_\x60{|}~-]{1,64}@(?:[a-z0-9-]+\.)+[a-z]{2,}`
const oneAddress = new RegExp(`^${address}$`, 'i')
const sender = new RegExp(`^(?:[^<>"@,;:\\p{C}]{1,100} <${address}>|${address})$`, 'iu')

// One plain address: no display name, list, spaces or line breaks.
export function isEmailAddress(value: string): boolean {
  return value.length <= 254 && oneAddress.test(value)
}

// One plain address, or a name and an address as in "Orders <orders@example.com>".
export function isEmailSender(value: string): boolean {
  return sender.test(value)
}

// Off unless every part is set and valid.
export function orderEmailConfig(env: Env = process.env) {
  const apiKey = env.RESEND_API_KEY?.trim()
  const from = env.ORDER_EMAIL_FROM?.trim() || env.AUTH_EMAIL_FROM?.trim()
  if (isKillSwitchSurfaceDisabled('email', env) || !apiKey || /\s/.test(apiKey) || !from || !isEmailSender(from)) return null
  // Emails one bakery may try to send per UTC day. 0 stops them all.
  const limit = env.ORDER_EMAIL_DAILY_LIMIT?.trim() ?? ''
  return { apiKey, from, dailyLimit: /^\d{1,4}$/.test(limit) ? Number(limit) : DEFAULT_DAILY_EMAILS }
}
