import { createHmac } from 'node:crypto'
import type { Db } from 'mongodb'
import { EARLY_ACCESS_CONTACT, type EarlyAccessContact } from '@/lib/earlyAccess/contact'
import { openEarlyAccess } from '@/lib/earlyAccess/gate'
import { PRIVATE_HEADERS, readOwnJson, visitorKey } from '@/lib/earlyAccess/request'
import { DAY, HOUR, turnCounter } from '@/lib/earlyAccess/limits'
import { createEarlyAccessStore } from '@/lib/earlyAccess/store'
import { cleanText } from '@/lib/earlyAccess/validation'
import { siteSender, type SiteSender } from '@/lib/siteEmail'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { orUnavailable } from '@/lib/workspace/deadline'
import { WorkspaceError, WorkspaceNotFoundError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { workspaceErrorResponse } from '@/lib/workspace/http'
import { assertKillSwitchOpen, isKillSwitchSurfaceDisabled } from '@/lib/workspace/killSwitch'
import { demoCalendar } from './calendarFile'
import { sendDemoEmails, type DemoEvent } from './email'
import { demoSettings } from './settings'
import { demoStore, notNow, type BookedTime, type Demo } from './store'
import { manageToken, readBookingToken, readDemoInvitation, readManageToken, type Visitor } from './tokens'
import type { BookedDemo, DemoMethod, DemoView, OpenTimes } from './types'
import { isTimeZone } from './when'

type Env = Record<string, string | undefined>

// Each in one clock hour or UTC day.
const LOOKS_HOURLY = 60
const CHANGES_HOURLY = 10
const EMAIL_DAILY = 5
const SITE_DAILY = 100

export const DEMO_ACTIONS = ['times', 'book', 'ask', 'view', 'other-times', 'move', 'cancel'] as const
type DemoAction = (typeof DEMO_ACTIONS)[number]

const PHONE = /^[+(\d][\d\s().x-]{6,29}$/i

// New demos follow the early access form. Existing ones can still be changed after it closes.
export function openDemos(env: Env = process.env, contact: EarlyAccessContact = EARLY_ACCESS_CONTACT): boolean {
  return openEarlyAccess(env, contact) !== null && !isKillSwitchSurfaceDisabled('demo-booking', env)
}

function parseStart(value: unknown): Date {
  const start = new Date(typeof value === 'string' ? value : '')
  if (Number.isNaN(start.getTime())) throw new WorkspaceValidationError(['Choose a time.'])
  return start
}

function parsePhone(value: unknown, method: DemoMethod): string {
  switch (method) {
    case 'video': return ''
    case 'phone': {
      const phone = cleanText(value)
      if (!PHONE.test(phone) || phone.replace(/\D/g, '').length < 7) throw new WorkspaceValidationError(['Enter the phone number we should call.'])
      return phone
    }
    default: {
      const exhaustive: never = method
      return exhaustive
    }
  }
}

function view(demo: Demo, now: Date): DemoView {
  const { status, start, end, method, videoLink } = demo
  return {
    status, start: start?.toISOString() ?? null, minutes: start && end ? Math.round((end.getTime() - start.getTime()) / 60_000) : 0,
    method, videoLink, open: status === 'booked' && !!start && start > now,
  }
}

export function demoBooking({ env, contact = EARLY_ACCESS_CONTACT, db, sender = siteSender, now = () => new Date() }: {
  env: Env
  contact?: EarlyAccessContact
  db: () => Promise<Db>
  sender?: SiteSender
  now?: () => Date
}) {
  const secret = env.BETTER_AUTH_SECRET ?? ''
  const badLink = () => new WorkspaceNotFoundError(`This link doesn’t work. Check that you opened all of it, or email ${contact.contactEmail}.`)

  async function run(request: Request): Promise<OpenTimes | BookedDemo | { asked: true } | { demo: DemoView }> {
    assertKillSwitchOpen('demo-booking', env)
    if (!isWorkspaceConfigured(env)) throw new WorkspaceError(503, 'demos_closed', 'Demos aren’t available right now. Please try again later.')
    const input = await readOwnJson(request)
    const body = input && typeof input === 'object' ? input as Record<string, unknown> : {}
    const action: DemoAction | undefined = DEMO_ACTIONS.find(name => name === body.action)
    const visitor = visitorKey(request, secret)

    const storage = <T>(message: string, work: (database: Db) => Promise<T>) => orUnavailable(message, async () => work(await db()))
    const allow = async (database: Db, kind: 'look' | 'change') => {
      const most = kind === 'look' ? LOOKS_HOURLY : CHANGES_HOURLY
      if (await turnCounter(database, now)(`demo-${kind}:${visitor}`, HOUR) > most) {
        throw new WorkspaceError(429, 'too_many_requests', 'Too many tries from your connection. Please wait an hour and try again.')
      }
    }
    // The same words for a link that has expired, was changed, or belongs to someone who was removed.
    const ended = () => new WorkspaceError(410, 'expired', 'This booking link has expired or doesn’t work. To book a demo, fill in the early access form again. If you’re on the list, you’ll keep your place.')
    // The person who has just sent the form, or who opened the link in their early access email.
    const applicant = (): { demoId: string; person: (database: Db) => Promise<Visitor> } => {
      if (!openDemos(env, contact)) throw new WorkspaceError(503, 'demos_closed', 'We aren’t booking demos online right now.')
      const at = now().getTime()
      const form = readBookingToken(secret, body.token, at)
      if (form) {
        const { demoId: id, ...visitor } = form
        return { demoId: id, person: async () => visitor }
      }
      const link = readDemoInvitation(secret, body.token, at)
      if (!link) throw ended()
      return {
        demoId: link.demoId,
        async person(database) {
          const found = await createEarlyAccessStore(database, now).find(link.person)
          if (!found) throw ended()
          return found
        },
      }
    }
    // The person with a demo's own link.
    const demoId = () => {
      const id = readManageToken(secret, body.token)
      if (!id) throw badLink()
      return id
    }
    const loadTimes = ({ except, person }: { except?: string; person?: (database: Db) => Promise<Visitor> }): Promise<OpenTimes> => storage('We couldn’t load the times. Please try again.', async database => {
      await allow(database, 'look')
      await person?.(database)
      const settings = await demoSettings(database)
      const times = await demoStore(database, now).openTimes(settings, except)
      return { times: times.map(time => time.toISOString()), minutes: settings.lengthMinutes, method: settings.method }
    })
    // Outside the time limit for storage: the demo is saved by now.
    const announce = async (event: DemoEvent, demo: Demo, database: Db) => {
      const { timeZone } = await demoSettings(database)
      return sendDemoEmails(event, demo, { env, db: database, store: demoStore(database, now), timeZone, tellOwner: true, sender })
    }
    const booked = async (event: 'booked' | 'moved', demo: BookedTime, database: Db): Promise<BookedDemo> => {
      // Already sent when the same form is sent twice.
      const state = demo.visitorEmail ?? await announce(event, demo, database).catch(() => null)
      return { demo: view(demo, now()), emailed: state === 'sent', calendar: demoCalendar(demo), manageToken: manageToken(secret, demo._id) }
    }
    const unsure = 'We couldn’t confirm that. Please try again.'

    switch (action) {
      case 'times': return loadTimes({ person: applicant().person })
      case 'book': case 'ask': {
        const { demoId: id, person: findPerson } = applicant()
        const timeZone = isTimeZone(body.timeZone) ? body.timeZone : null
        const start = action === 'book' ? parseStart(body.start) : null
        const saved = await storage(unsure, async database => {
          await allow(database, 'change')
          const person = await findPerson(database)
          const { method, timeZone: ownerZone } = await demoSettings(database)
          const details = { phone: parsePhone(body.phone, method), timeZone: timeZone ?? ownerZone }
          const count = turnCounter(database, now)
          const address = createHmac('sha256', secret).update(`demo:${person.email}`).digest('hex')
          if (await count(`demo-email:${address}`, DAY) > EMAIL_DAILY || await count('demo-site', DAY) > SITE_DAILY) throw notNow()
          const store = demoStore(database, now)
          return start
            ? { database, booked: await store.book(id, person, start, details) }
            : { database, asked: await store.request(id, person, details) }
        })
        if (saved.booked) return booked('booked', saved.booked, saved.database)
        // The same answer whether or not they were already waiting.
        if (saved.asked) await announce('asked', saved.asked, saved.database).catch(() => undefined)
        return { asked: true }
      }
      case 'view': {
        const id = demoId()
        const demo = await storage('We couldn’t load your demo. Please try again.', async database => {
          await allow(database, 'look')
          return demoStore(database, now).find(id)
        })
        if (!demo?.email) throw badLink()
        return { demo: view(demo, now()) }
      }
      case 'other-times': return loadTimes({ except: demoId() })
      case 'move': {
        const id = demoId()
        const start = parseStart(body.start)
        const moved = await storage(unsure, async database => {
          await allow(database, 'change')
          return { database, demo: await demoStore(database, now).move(id, start) }
        })
        return booked('moved', moved.demo, moved.database)
      }
      case 'cancel': {
        const id = demoId()
        const cancelled = await storage(unsure, async database => {
          await allow(database, 'change')
          return { database, demo: await demoStore(database, now).cancel(id, 'visitor') }
        })
        await announce('cancelled', cancelled.demo, cancelled.database).catch(() => undefined)
        return { demo: view(cancelled.demo, now()) }
      }
      case undefined: throw new WorkspaceValidationError(['Choose something to do.'])
      default: {
        const exhaustive: never = action
        return exhaustive
      }
    }
  }

  return async (request: Request): Promise<Response> => {
    try {
      return Response.json(await run(request), { headers: PRIVATE_HEADERS })
    } catch (error) {
      return workspaceErrorResponse(error)
    }
  }
}
