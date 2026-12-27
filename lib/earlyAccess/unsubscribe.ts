import { requestKey } from '@/lib/admin/invites'
import { readToken, signToken } from '@/lib/signedToken'

const KEY = /^[a-f0-9]{64}$/

// Holds a scrambled form of the email, so the link gives nothing away if it's shared.
// After the "#", so the browser never sends it in an address, a log or a referrer.
export function unsubscribeLink(origin: string, secret: string, email: string): string {
  return `${origin}/unsubscribe#token=${signToken(secret, 'unsubscribe', requestKey(email))}`
}

export function unsubscribeKey(secret: string, token: unknown): string | null {
  const key = readToken(secret, 'unsubscribe', token)
  return key && KEY.test(key) ? key : null
}
