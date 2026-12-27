// Safe for the browser: no server imports here.

export const RESET_MINUTES = 60

const TOKEN = /^[A-Za-z0-9_-]{16,128}$/

// After the "#", so the browser never sends it in an address, a log or a referrer.
export function resetLink(origin: string, token: string): string {
  return `${origin}/reset-password#token=${encodeURIComponent(token)}`
}

export function resetTokenFromHash(hash: string): string | null {
  const token = new URLSearchParams(hash.replace(/^#/, '')).get('token')
  return token && TOKEN.test(token) ? token : null
}
