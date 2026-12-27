// Safe for the browser: no server imports here.

// Sent with a sign-up made from an invite link.
export const INVITE_HEADER = 'x-doughforge-invite'

const TOKEN = /^[A-Za-z0-9_-]{43}$/

export function isInviteToken(value: unknown): value is string {
  return typeof value === 'string' && TOKEN.test(value)
}

// After the "#", so the browser never sends it in an address, a log or a referrer.
export function inviteLink(origin: string, token: string): string {
  return `${origin}/sign-up#invite=${token}`
}

// True for a link that was cut short or changed too, so the page can say so.
export function hasInviteHash(hash: string): boolean {
  return hash.startsWith('#invite=')
}

export function inviteFromHash(hash: string): string | null {
  const token = new URLSearchParams(hash.replace(/^#/, '')).get('invite')
  return isInviteToken(token) ? token : null
}
