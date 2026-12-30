import { createHmac } from 'node:crypto'
import { requestKey } from '@/lib/admin/invites'
import { openDemos } from '@/lib/demoBooking/handlers'
import { bookingLink, demoInvitation, INVITATION_DAYS } from '@/lib/demoBooking/tokens'
import type { EmailMessage, SendResult } from '@/lib/orderEmail/resend'
import { composeSiteEmail, siteEmailConfig, siteSender, type SiteSender } from '@/lib/siteEmail'
import { EARLY_ACCESS_CONTACT, type EarlyAccessContact } from './contact'
import type { EarlyAccessStore, WelcomeState } from './types'

type Env = Record<string, string | undefined>

// Confirmations always come from this address, whatever AUTH_EMAIL_FROM says. Resend must have
// verified its domain.
export const WELCOME_FROM = `${EARLY_ACCESS_CONTACT.operatorName} <${EARLY_ACCESS_CONTACT.contactEmail}>`

// A confirmation, not marketing: people get it whether or not they ticked the box, so don't add
// news or offers. It leaves out the name and bakery, because whoever typed them may not own the
// address.
export function welcomeEmail({ from, to, link, id }: { from: string; to: string; link: string | null; id: string }): EmailMessage {
  return composeSiteEmail(from, to, 'Thank you for joining DoughForge early access', [
    'Hello,',
    'Thank you for signing up. You’re on the DoughForge early access list, and we’ll email you when there’s a place for your bakery.',
    ...(link ? [
      `If you’d like to see DoughForge before then, you can book a demo. This link works for ${INVITATION_DAYS} days.`,
      { label: 'Book a demo', href: link },
    ] : []),
    'Didn’t ask for this? Reply to this email and we’ll remove you.',
  ], `early-access/${id}`)
}

// Null when nothing was due or a limit was reached. `visitor` is who sent the form, or null when
// the site owner asked for it.
export async function sendWelcome(email: string, { env, contact, store, visitor, sender = siteSender }: {
  env: Env; contact: EarlyAccessContact; store: EarlyAccessStore; visitor: string | null; sender?: SiteSender
}): Promise<WelcomeState | 'off' | null> {
  const config = siteEmailConfig(env, WELCOME_FROM)
  if (!config) return 'off'
  const secret = env.BETTER_AUTH_SECRET ?? ''
  const address = createHmac('sha256', secret).update(`welcome:${email}`).digest('hex')
  const welcome = await store.startWelcome(email, visitor === null ? null : { visitor, address })
  if (!welcome) return null
  const link = openDemos(env, contact) ? bookingLink(config.origin, demoInvitation(secret, { person: requestKey(email), id: welcome.id })) : null
  const { state }: SendResult = await sender(config.apiKey).send(welcomeEmail({ from: config.from, to: email, link, id: welcome.id }))
    .catch(() => ({ state: 'unknown' }))
  // If this fails, it stays "unknown", which is what it was saved as before sending.
  await store.finishWelcome(email, { ...welcome, state })
    .catch(() => console.error('An early access confirmation was tried, but not saved whether it was sent.'))
  return state
}
