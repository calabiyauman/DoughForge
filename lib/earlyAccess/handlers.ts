import { createHmac } from 'node:crypto'
import { siteOwner } from '@/lib/admin/access'
import { plainNotFound } from '@/lib/admin/request'
import { WorkspaceError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { workspaceErrorResponse } from '@/lib/workspace/http'
import type { WorkspaceActor } from '@/lib/workspace/types'
import type { EarlyAccessContact } from './contact'
import { earlyAccessCsv } from './csv'
import { openEarlyAccess } from './gate'
import type { EarlyAccessStore } from './types'
import { normalizeEmail, parseEarlyAccess } from './validation'

type Env = Record<string, string | undefined>
const PRIVATE = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }

// The same words for a new email and one already on the list, so nobody can check who signed up.
const SAVED = 'You’re on the early access list. If you asked before, we kept your first answers.'

async function readOwnJson(request: Request): Promise<unknown> {
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json' || request.headers.get('sec-fetch-site') === 'cross-site') {
    throw new WorkspaceError(403, 'forbidden', 'Use the form on the DoughForge website.')
  }
  const text = await request.text()
  if (text.length > 8_192) throw new WorkspaceError(413, 'request_too_large', 'That’s too much text. Shorten your answers and try again.')
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

// Vercel sets this header itself, so a visitor can't choose it. The address is never stored.
function visitorKey(request: Request, secret: string): string {
  const address = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown'
  return createHmac('sha256', secret).update(`early-access:${address}`).digest('hex')
}

export function requestEarlyAccess({ env, contact, store, count }: {
  env: Env
  contact: EarlyAccessContact
  store: () => Promise<EarlyAccessStore>
  count: () => Promise<void>
}) {
  return async (request: Request): Promise<Response> => {
    try {
      if (!openEarlyAccess(env, contact)) throw new WorkspaceError(503, 'early_access_closed', 'Early access isn’t open yet. Nothing was saved.')
      const input = parseEarlyAccess(await readOwnJson(request))
      try {
        const list = await store()
        const turn = await list.takeTurn(visitorKey(request, env.BETTER_AUTH_SECRET ?? ''))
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
      } catch (error) {
        if (error instanceof WorkspaceError) throw error
        // The name only: a database error can quote the record it was given.
        console.error('Early access storage failed:', error instanceof Error ? error.name : 'unknown error')
        throw new WorkspaceError(503, 'storage_unavailable', 'We couldn’t confirm that your request was saved. Please try again later.')
      }
      // Counted for repeats too. Only the total is kept, and a failure here doesn't undo the request.
      await count().catch(() => undefined)
      return Response.json({ message: SAVED }, { headers: PRIVATE })
    } catch (error) {
      return workspaceErrorResponse(error)
    }
  }
}

export function manageEarlyAccess({ env, actor, store }: {
  env: Env
  actor: () => Promise<WorkspaceActor | null>
  store: () => Promise<EarlyAccessStore>
}) {
  return {
    async exportCsv(): Promise<Response> {
      try {
        if (!await siteOwner(actor, env)) return plainNotFound()
        return new Response(earlyAccessCsv(await (await store()).list()), {
          headers: { ...PRIVATE, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="early-access.csv"' },
        })
      } catch (error) {
        return workspaceErrorResponse(error)
      }
    },
    async remove(request: Request): Promise<Response> {
      try {
        if (!await siteOwner(actor, env)) return plainNotFound()
        const body = await readOwnJson(request)
        const email = normalizeEmail(body && typeof body === 'object' && 'email' in body ? body.email : '')
        if (!email) throw new WorkspaceValidationError(['Choose a request to delete.'])
        return Response.json({ deleted: await (await store()).remove(email) }, { headers: PRIVATE })
      } catch (error) {
        return workspaceErrorResponse(error)
      }
    },
  }
}
