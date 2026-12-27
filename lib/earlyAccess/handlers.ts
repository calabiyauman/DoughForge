import { setTimeout as wait } from 'node:timers/promises'
import type { Db } from 'mongodb'
import { siteOwner } from '@/lib/admin/access'
import { audited } from '@/lib/admin/audit'
import { plainNotFound } from '@/lib/admin/request'
import { openDemos } from '@/lib/demoBooking/handlers'
import { bookingToken } from '@/lib/demoBooking/tokens'
import { resendProvider } from '@/lib/orderEmail/resend'
import { siteOrigin } from '@/lib/passwordReset/config'
import type { SiteSender } from '@/lib/siteEmail'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { orUnavailable, withDeadline } from '@/lib/workspace/deadline'
import { WorkspaceError, WorkspaceNotFoundError } from '@/lib/workspace/errors'
import { workspaceErrorResponse } from '@/lib/workspace/http'
import type { WorkspaceActor } from '@/lib/workspace/types'
import type { EarlyAccessContact } from './contact'
import { marketingCsv } from './csv'
import { openEarlyAccess } from './gate'
import { HOUR, turnCounter } from './limits'
import { PRIVATE_HEADERS, readOwnJson, visitorKey } from './request'
import { createEarlyAccessStore } from './store'
import type { EarlyAccessStore } from './types'
import { unsubscribeKey, unsubscribeLink } from './unsubscribe'
import { parseEarlyAccess } from './validation'
import { sendWelcome } from './welcome'

type Env = Record<string, string | undefined>

// The same words for a new email and one already on the list, so nobody can check who signed up.
const SAVED = 'You’re on the early access list. If you asked before, we kept your first answers.'

const COUNT_DEADLINE_MS = 1_500
const UNSUBSCRIBES_HOURLY = 30

// Only some people are sent an email, and sending takes time. Every answer waits this long after
// saving, and sending gives up sooner, so the time doesn't show who was already on the list.
const AFTER_SAVING_MS = 2_500
const WELCOME_SEND_MS = 2_000
const WELCOME_DEADLINE_MS = 5_000
const quickSender: SiteSender = apiKey => resendProvider(apiKey, fetch, WELCOME_SEND_MS)

export function requestEarlyAccess({ env, contact, store, count, sender = quickSender, afterSavingMs = AFTER_SAVING_MS }: {
  env: Env
  contact: EarlyAccessContact
  store: () => Promise<EarlyAccessStore>
  count: () => Promise<void>
  sender?: SiteSender
  afterSavingMs?: number
}) {
  return async (request: Request): Promise<Response> => {
    try {
      if (!openEarlyAccess(env, contact)) throw new WorkspaceError(503, 'early_access_closed', 'Early access isn’t open yet. Nothing was saved.')
      const input = parseEarlyAccess(await readOwnJson(request))
      const secret = env.BETTER_AUTH_SECRET ?? ''
      const visitor = visitorKey(request, secret)
      const list = await orUnavailable('We couldn’t confirm that your request was saved. Please try again. Sending it twice is fine.', async () => {
        const list = await store()
        const turn = await list.takeTurn(visitor)
        switch (turn) {
          case 'ok': break
          case 'visitor-limit': throw new WorkspaceError(429, 'too_many_requests', 'Too many requests from your connection. Nothing was saved. Try again in an hour.')
          case 'daily-limit': throw new WorkspaceError(429, 'too_many_requests', 'We’ve had a lot of requests today. Nothing was saved. Try again tomorrow.')
          default: {
            const exhaustive: never = turn
            throw exhaustive
          }
        }
        await list.save(input)
        return list
      })
      // The request is saved, and nothing here undoes it or changes the answer.
      await Promise.all([
        // Counted for repeats too. Only the total is kept.
        withDeadline(count(), COUNT_DEADLINE_MS).catch(() => undefined),
        withDeadline(sendWelcome(input.email, { env, contact, store: list, visitor, sender }), WELCOME_DEADLINE_MS)
          .catch(() => console.error('An early access request was saved, but its confirmation email had a problem.')),
        wait(afterSavingMs),
      ])
      const demoToken = openDemos(env, contact) ? bookingToken(secret, input) : null
      return Response.json({ message: SAVED, demoToken }, { headers: PRIVATE_HEADERS })
    } catch (error) {
      return workspaceErrorResponse(error)
    }
  }
}

// Works while the form is closed and whatever is switched off: people must always be able to stop
// marketing. The answer never says whether the address is on the list.
export function unsubscribe({ env, db }: { env: Env; db: () => Promise<Db> }) {
  return async (request: Request): Promise<Response> => {
    try {
      const body = await readOwnJson(request)
      const secret = env.BETTER_AUTH_SECRET ?? ''
      const key = unsubscribeKey(secret, body && typeof body === 'object' && 'token' in body ? body.token : null)
      if (!key) throw new WorkspaceNotFoundError('This link doesn’t work. Check that you opened all of it, or email us and we’ll take you off.')
      const failed = 'We couldn’t confirm that you’re unsubscribed. Please try again.'
      if (!isWorkspaceConfigured(env)) throw new WorkspaceError(503, 'storage_unavailable', failed)
      await orUnavailable(failed, async () => {
        const database = await db()
        if (await turnCounter(database)(`unsubscribe:${visitorKey(request, secret)}`, HOUR) > UNSUBSCRIBES_HOURLY) {
          throw new WorkspaceError(429, 'too_many_requests', 'Too many tries from your connection. Please wait an hour and try again.')
        }
        await createEarlyAccessStore(database).unsubscribe(key)
      })
      return Response.json({ unsubscribed: true }, { headers: PRIVATE_HEADERS })
    } catch (error) {
      return workspaceErrorResponse(error)
    }
  }
}

export function exportMarketingList({ env, actor, store, db }: {
  env: Env
  actor: () => Promise<WorkspaceActor | null>
  store: () => Promise<EarlyAccessStore>
  db: () => Promise<Db>
}) {
  return async (): Promise<Response> => {
    try {
      const owner = await siteOwner(actor, env)
      if (!owner) return plainNotFound()
      const origin = siteOrigin(env.BETTER_AUTH_URL)
      const secret = env.BETTER_AUTH_SECRET ?? ''
      const target = { actorId: owner.userId, action: 'export-marketing-list', targetType: 'list', targetId: 'marketing', reason: '', detail: '' } as const
      const file = await audited(await db(), target, async () => (
        marketingCsv(await (await store()).list(), email => origin ? unsubscribeLink(origin, secret, email) : '')
      ))
      return new Response(file, {
        headers: { ...PRIVATE_HEADERS, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="doughforge-marketing-list.csv"' },
      })
    } catch (error) {
      return workspaceErrorResponse(error)
    }
  }
}
