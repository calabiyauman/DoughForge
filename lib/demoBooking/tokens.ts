import { createHash, randomUUID } from 'node:crypto'
import { readToken, signToken } from '@/lib/signedToken'

export const BOOKING_TOKEN_MINUTES = 60

// Who filled in the form, as they typed it. Nothing here is read from the list, so using
// someone else's email shows nothing about them.
export interface Visitor { email: string; name: string; bakeryName: string }
type Ticket = Visitor & { id: string; until: number }

export function bookingToken(secret: string, { email, name, bakeryName }: Visitor, now = Date.now()): string {
  const ticket: Ticket = { email, name, bakeryName, id: randomUUID(), until: now + BOOKING_TOKEN_MINUTES * 60_000 }
  return signToken(secret, 'demo-booking', JSON.stringify(ticket))
}

// Each form sent makes one demo at most, so its ID decides the demo's ID.
export function readBookingToken(secret: string, token: unknown, now = Date.now()): (Visitor & { demoId: string }) | null {
  const value = readToken(secret, 'demo-booking', token)
  if (!value) return null
  const { id, until, email, name, bakeryName } = JSON.parse(value) as Ticket
  return until > now ? { demoId: createHash('sha256').update(id).digest('hex'), email, name, bakeryName } : null
}

export const manageToken = (secret: string, demoId: string) => signToken(secret, 'demo-manage', demoId)
export const readManageToken = (secret: string, token: unknown) => readToken(secret, 'demo-manage', token)

// After the "#", so the browser never sends it in an address, a log or a referrer.
export const manageLink = (origin: string, token: string) => `${origin}/your-demo#token=${token}`
