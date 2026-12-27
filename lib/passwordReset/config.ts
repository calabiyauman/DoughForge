import { isEmailSender } from '@/lib/orderEmail/config'
import { isKillSwitchSurfaceDisabled } from '@/lib/workspace/killSwitch'

type Env = Record<string, string | undefined>

// Links are built from this and never from the request, whose Host header anyone can set.
export function siteOrigin(value: string | undefined): string | null {
  try {
    const url = new URL(value?.trim() ?? '')
    return url.protocol === 'https:' || (url.protocol === 'http:' && url.hostname === 'localhost') ? url.origin : null
  } catch {
    return null
  }
}

// Off unless every part is set and valid.
export function passwordResetConfig(env: Env = process.env) {
  const apiKey = env.RESEND_API_KEY?.trim()
  const from = env.AUTH_EMAIL_FROM?.trim()
  const origin = siteOrigin(env.BETTER_AUTH_URL)
  if (isKillSwitchSurfaceDisabled('password-reset', env) || !apiKey || /\s/.test(apiKey) || !from || !isEmailSender(from) || !origin) return null
  return { apiKey, from, origin }
}
