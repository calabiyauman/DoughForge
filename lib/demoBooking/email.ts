import { EARLY_ACCESS_CONTACT } from '@/lib/earlyAccess/contact'
import { isEmailSender } from '@/lib/orderEmail/config'
import { resendProvider, type EmailMessage, type EmailProvider, type SendResult } from '@/lib/orderEmail/resend'
import { escapeHtml } from '@/lib/orderEmail/template'
import { siteOrigin } from '@/lib/passwordReset/config'
import { isKillSwitchSurfaceDisabled } from '@/lib/workspace/killSwitch'
import { demoCalendar } from './calendarFile'
import type { BookedTime, Demo, DemoStore, EmailState } from './store'
import { manageLink, manageToken } from './tokens'
import { howItHappens } from './types'
import { showWhen } from './when'

type Env = Record<string, string | undefined>
export type DemoEvent = 'asked' | 'booked' | 'moved' | 'cancelled'

// The visitor is waiting for the page while these are sent.
const SEND_TIMEOUT = 6_000

// Off unless every part is set and valid.
export function demoEmailConfig(env: Env = process.env) {
  const apiKey = env.RESEND_API_KEY?.trim()
  const from = env.AUTH_EMAIL_FROM?.trim()
  const origin = siteOrigin(env.BETTER_AUTH_URL)
  if (isKillSwitchSurfaceDisabled('email', env) || !apiKey || /\s/.test(apiKey) || !from || !isEmailSender(from) || !origin) return null
  return { apiKey, from, origin }
}

const hasTime = (demo: Demo): demo is BookedTime => demo.start !== null && demo.end !== null

function compose(from: string, to: string, subject: string, paragraphs: string[], idempotencyKey: string): EmailMessage {
  const html = paragraphs.map(text => /^https:\/\/\S+$|^http:\/\/localhost\S+$/.test(text)
    ? `<p><a href="${escapeHtml(text)}">${escapeHtml(text)}</a></p>`
    : `<p>${escapeHtml(text).replace(/\n/g, '<br>')}</p>`).join('')
  return {
    from, to, replyTo: EARLY_ACCESS_CONTACT.contactEmail, subject, text: paragraphs.join('\n\n'), idempotencyKey,
    html: `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#202435">${html}</div>`,
  }
}

// About the demo only, with no marketing. Leaves out the name and bakery: whoever filled in
// the form typed them, and it may not be the person who owns this address.
export function visitorEmail(event: DemoEvent, demo: Demo, { from, link }: { from: string; link: string }): EmailMessage | null {
  if (!hasTime(demo)) return null
  const when = showWhen(demo.start, demo.timeZone)
  const key = `demo/${demo._id}/${demo.revision}/visitor`
  const minutes = Math.round((demo.end.getTime() - demo.start.getTime()) / 60_000)
  const details = [
    howItHappens(demo), ...(demo.videoLink ? [demo.videoLink] : []),
    'To change the time or cancel, open this link:', link,
    'If you didn’t ask for a demo, you can cancel it with the same link.',
    'Questions? Reply to this email.',
  ]
  const calendar = { attachments: [{ filename: 'doughforge-demo.ics', content: Buffer.from(demoCalendar(demo)).toString('base64'), contentType: 'text/calendar; charset=utf-8' }] }
  switch (event) {
    case 'asked': return null
    case 'booked': return {
      ...compose(from, demo.email, `Your DoughForge demo: ${when}`, ['Hello,', `Your DoughForge demo is booked for ${when}. It takes about ${minutes} minutes.`, ...details], key), ...calendar,
    }
    case 'moved': return {
      ...compose(from, demo.email, `Your DoughForge demo moved: ${when}`, ['Hello,', `Your DoughForge demo is now on ${when}. It takes about ${minutes} minutes.`, ...details], key), ...calendar,
    }
    case 'cancelled': return compose(from, demo.email, 'Your DoughForge demo is cancelled', [
      'Hello,', `Your DoughForge demo on ${when} is cancelled. If you added it to your calendar, please delete it there.`, 'If you’d like another time, reply to this email.',
    ], key)
    default: {
      const exhaustive: never = event
      return exhaustive
    }
  }
}

function headline(event: DemoEvent): string {
  switch (event) {
    case 'asked': return 'Someone asked for a demo'
    case 'booked': return 'Demo booked'
    case 'moved': return 'Demo moved'
    case 'cancelled': return 'Demo cancelled'
    default: {
      const exhaustive: never = event
      return exhaustive
    }
  }
}

export function ownerEmail(event: DemoEvent, demo: Demo, { from, origin, timeZone }: { from: string; origin: string; timeZone: string }): EmailMessage {
  const when = demo.start ? showWhen(demo.start, timeZone) : ''
  const person = [
    demo.name && `Name: ${demo.name}`, demo.bakeryName && `Bakery: ${demo.bakeryName}`, `Email: ${demo.email}`, demo.phone && `Phone: ${demo.phone}`,
    `Their time zone: ${demo.timeZone}`,
  ].filter(Boolean).join('\n')
  return compose(from, EARLY_ACCESS_CONTACT.contactEmail, when ? `${headline(event)}: ${when}` : headline(event), [
    when ? `${headline(event)}: ${when}.` : `${headline(event)}. No times were open, so email them to find one.`,
    person, 'See all demos:', `${origin}/admin/demos`,
  ], `demo/${demo._id}/${demo.revision}/owner`)
}

export type DemoSender = (apiKey: string) => EmailProvider
export const demoSender: DemoSender = apiKey => resendProvider(apiKey, fetch, SEND_TIMEOUT)

// Sends what's needed and saves how it went. Never throws: the demo is already saved, and
// an email problem doesn't undo it.
export async function sendDemoEmails(event: DemoEvent, demo: Demo, { env, store, timeZone, tellOwner, sender }: {
  env: Env; store: DemoStore; timeZone: string; tellOwner: boolean; sender: DemoSender
}): Promise<EmailState | null> {
  const config = demoEmailConfig(env)
  const send = async (message: EmailMessage | null): Promise<EmailState | null> => {
    if (!message) return null
    if (!config) return 'off'
    const result: SendResult = await sender(config.apiKey).send(message).catch(() => ({ state: 'unknown' }))
    return result.state
  }
  const { from, origin } = config ?? { from: '', origin: '' }
  const link = manageLink(origin, manageToken(env.BETTER_AUTH_SECRET ?? '', demo._id))
  const [visitor, owner] = await Promise.all([
    send(visitorEmail(event, demo, { from, link })),
    send(tellOwner ? ownerEmail(event, demo, { from, origin, timeZone }) : null),
  ])
  await store.saveEmails(demo, { visitorEmail: visitor, ownerEmail: owner })
    .catch(() => console.error('A demo was saved, but not whether its emails were sent.'))
  return visitor
}
