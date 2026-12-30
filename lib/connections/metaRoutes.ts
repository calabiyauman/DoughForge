import { randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
import { storeOnConnect } from '@/lib/business-settings/metaDetails'
import { settingsStore } from '@/lib/business-settings/store'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getMongoDb } from '@/lib/workspace/mongo'
import { WorkspaceAuthError, WorkspaceForbiddenError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { readJsonBody } from '@/lib/workspace/http'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { requireWorkspaceSession } from '@/lib/workspace/session'
import { parseBakeryId } from '@/lib/workspace/validation'
import { importInboxHistory } from '@/lib/social/history'
import { connectionErrorResponse } from './http'
import { metaConfig, signedMetaUser, type MetaId } from './meta'
import { bakeryConnections } from './server'
import { cancelConnection, confirmConnection, disconnect, finishConnection, removeMetaAccount, startConnection, viewConnection, type CallbackResult } from './service'
import { providerName } from './types'

const ACTIONS = ['start', 'confirm', 'cancel', 'disconnect'] as const
type Action = (typeof ACTIONS)[number]
const noStore = { 'Cache-Control': 'private, no-store' }

async function run(provider: MetaId, action: Action, body: Record<string, unknown>) {
  const signedIn = await requireWorkspaceSession()
  const { actor } = signedIn
  const store = await getMongoWorkspaceStore()
  const connections = await bakeryConnections()
  const bakeryId = parseBakeryId(body.bakeryId)
  const connectionId = typeof body.connectionId === 'string' ? body.connectionId : ''
  const view = () => viewConnection(store, connections, actor, provider, bakeryId)
  switch (action) {
    case 'start': return { url: await startConnection(store, connections, signedIn, provider, { bakeryId, consent: body.consent === true }) }
    case 'confirm': {
      const pageId = typeof body.pageId === 'string' ? body.pageId : ''
      const confirmed = await confirmConnection(store, connections, actor, provider, { bakeryId, connectionId, pageId })
      const { bakeryId: id } = await view()
      const stored = await storeOnConnect(store, settingsStore(await getMongoDb()), connections, actor, id, provider)
      if (provider === 'facebook') await importInboxHistory(connections, id, actor.userId).catch(() => undefined)
      return { ...confirmed, stored, view: await view() }
    }
    case 'cancel': return { ...await cancelConnection(store, connections, actor, provider, { bakeryId, connectionId }), view: await view() }
    case 'disconnect': return { ...await disconnect(store, connections, actor, provider, { bakeryId }), view: await view() }
    default: {
      const exhaustive: never = action
      return exhaustive
    }
  }
}

export function metaActions(provider: MetaId) {
  return async function POST(request: Request) {
    try {
      if (request.headers.get('content-type')?.split(';')[0] !== 'application/json' || request.headers.get('sec-fetch-site') === 'cross-site') {
        throw new WorkspaceForbiddenError('Use the Connected Accounts page to do this.')
      }
      const body = await readJsonBody(request, 10_000)
      const input = body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : {}
      const action = ACTIONS.find(entry => entry === input.action)
      if (!action) throw new WorkspaceValidationError(['Choose what to do with this connection.'])
      return NextResponse.json(await run(provider, action, input), { headers: noStore })
    } catch (error) {
      return connectionErrorResponse(error)
    }
  }
}

function leave(path: string) {
  return new Response(null, { status: 303, headers: { Location: path, ...noStore, 'Referrer-Policy': 'no-referrer' } })
}

export function metaCallback(provider: MetaId) {
  return async function GET(request: Request) {
    let result: CallbackResult
    try {
      const signedIn = await requireWorkspaceSession()
      const reply = new URL(request.url).searchParams
      const read = (name: string) => (reply.get(name) ?? '').slice(0, 2_000)
      result = await finishConnection(await getMongoWorkspaceStore(), await bakeryConnections(), signedIn, provider, {
        state: read('state'), code: read('code'), error: read('error'),
      })
    } catch (error) {
      if (error instanceof WorkspaceAuthError) return leave('/sign-in?next=/workspace/connections')
      console.error(`${providerName(provider)} callback failed:`, error instanceof Error ? error.name : 'unknown')
      result = 'failed'
    }
    return leave(`/workspace/connections?${provider}=${result}#${provider}`)
  }
}

// Meta calls this when someone removes DoughForge from their settings or asks for their data to be deleted.
export function metaRemoval(provider: MetaId) {
  return async function POST(request: Request) {
    const config = metaConfig(provider)
    if (!config || !isWorkspaceConfigured()) return new Response('Unavailable', { status: 503, headers: noStore })
    try {
      const body = (await request.text()).slice(0, 10_000)
      const userId = signedMetaUser(new URLSearchParams(body).get('signed_request') ?? '', config.secret)
      if (!userId) return new Response('Invalid request', { status: 400, headers: noStore })
      await removeMetaAccount(await bakeryConnections(), provider, userId)
      const code = randomBytes(8).toString('hex')
      const url = new URL('/connection-removed', config.redirectUri)
      url.searchParams.set('code', code)
      return Response.json({ url: url.toString(), confirmation_code: code }, { headers: noStore })
    } catch (error) {
      console.error(`${providerName(provider)} removal failed:`, error instanceof Error ? error.name : 'unknown')
      return new Response('Try again', { status: 503, headers: noStore })
    }
  }
}
