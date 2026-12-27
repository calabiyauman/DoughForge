import { createHash, randomUUID } from 'node:crypto'
import { readToken, signToken } from '@/lib/signedToken'

export const BOOKING_TOKEN_MINUTES = 60
// For the link in the early access email.
export const INVITATION_DAYS = 30

// Who filled in the form, as they typed it. Nothing here is read from the list, so using
// someone else's email shows nothing about them.
export interface Visitor { email: string; name: string; bakeryName: string }
type Ticket = Visitor & { id: string; until: number }

export function bookingToken(secret: string, { email, name, bakeryName }: Visitor, now = Date.now()): string {
  const ticket: Ticket = { email, name, bakeryName, id: randomUUID(), until: now + BOOKING_TOKEN_MINUTES * 60_000 }
  return signToken(secret, 'demo-booking', JSON.stringify(ticket))
}

const demoIdFor = (id: string) => createHash('sha256').update(id).digest('hex')

// Each form sent makes one demo at most, so its ID decides the demo's ID.
export function readBookingToken(secret: string, token: unknown, now = Date.now()): (Visitor & { demoId: string }) | null {
  const value = readToken(secret, 'demo-booking', token)
  if (!value) return null
  const { id, until, email, name, bakeryName } = JSON.parse(value) as Ticket
  return until > now ? { demoId: demoIdFor(id), email, name, bakeryName } : null
}

// Emailed to someone on the list. Holds a scrambled form of their email, so it gives nothing away
// if it's shared, and stops working if they're removed. Each email makes one demo at most.
type Invitation = { person: string; id: string; until: number }

export function demoInvitation(secret: string, { person, id }: Pick<Invitation, 'person' | 'id'>, now = Date.now()): string {
  const invitation: Invitation = { person, id, until: now + INVITATION_DAYS * 86_400_000 }
  return signToken(secret, 'demo-invitation', JSON.stringify(invitation))
}

export function readDemoInvitation(secret: string, token: unknown, now = Date.now()): { demoId: string; person: string } | null {
  const value = readToken(secret, 'demo-invitation', token)
  if (!value) return null
  const { person, id, until } = JSON.parse(value) as Invitation
  return until > now ? { demoId: demoIdFor(id), person } : null
}

export const manageToken = (secret: string, demoId: string) => signToken(secret, 'demo-manage', demoId)
export const readManageToken = (secret: string, token: unknown) => readToken(secret, 'demo-manage', token)

// After the "#", so the browser never sends it in an address, a log or a referrer.
export const manageLink = (origin: string, token: string) => `${origin}/your-demo#token=${token}`
export const bookingLink = (origin: string, token: string) => `${origin}/book-a-demo#token=${token}`
