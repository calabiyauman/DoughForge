import { createHmac, timingSafeEqual } from 'node:crypto'

// What a link lets its holder do. A token made for one never works for another.
export type TokenPurpose = 'unsubscribe' | 'demo-booking' | 'demo-invitation' | 'demo-manage' | 'order-status'

function signature(secret: string, purpose: TokenPurpose, payload: string): Buffer {
  return createHmac('sha256', secret).update(`${purpose}:${payload}`).digest()
}

// Signed, not encrypted: whoever holds the token can read what's in it.
export function signToken(secret: string, purpose: TokenPurpose, value: string): string {
  if (!secret) throw new Error('A signing secret is needed.')
  const payload = Buffer.from(value).toString('base64url')
  return `${payload}.${signature(secret, purpose, payload).toString('base64url')}`
}

export function readToken(secret: string, purpose: TokenPurpose, token: unknown): string | null {
  if (!secret || typeof token !== 'string' || token.length > 2_000) return null
  const [payload, given, ...rest] = token.split('.')
  if (!payload || !given || rest.length) return null
  const expected = signature(secret, purpose, payload)
  const actual = Buffer.from(given, 'base64url')
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null
  return Buffer.from(payload, 'base64url').toString()
}
