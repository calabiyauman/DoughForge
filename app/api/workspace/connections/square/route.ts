import { NextResponse } from 'next/server'
import { connectionErrorResponse } from '@/lib/connections/http'
import { bakeryConnections } from '@/lib/connections/server'
import { cancelConnection, confirmConnection, disconnect, startConnection, viewConnection } from '@/lib/connections/service'
import { confirmSquareSync, parseSyncInput, previewSquareSync, squareLocations } from '@/lib/connections/squareSync'
import { WorkspaceForbiddenError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { readJsonBody } from '@/lib/workspace/http'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { requireWorkspaceSession } from '@/lib/workspace/session'
import { parseBakeryId } from '@/lib/workspace/validation'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const ACTIONS = ['start', 'confirm', 'cancel', 'disconnect', 'locations', 'preview', 'import'] as const
type Action = (typeof ACTIONS)[number]

async function run(action: Action, body: Record<string, unknown>) {
  const signedIn = await requireWorkspaceSession()
  const { actor } = signedIn
  const store = await getMongoWorkspaceStore()
  const connections = await bakeryConnections()
  const bakeryId = parseBakeryId(body.bakeryId)
  const connectionId = typeof body.connectionId === 'string' ? body.connectionId : ''
  // These change the card, so the page gets the state it should now show.
  const view = () => viewConnection(store, connections, actor, 'square', bakeryId)
  switch (action) {
    case 'start': return { url: await startConnection(store, connections, signedIn, 'square', { bakeryId, consent: body.consent === true }) }
    case 'confirm': return { ...await confirmConnection(store, connections, actor, 'square', { bakeryId, connectionId }), view: await view() }
    case 'cancel': return { ...await cancelConnection(store, connections, actor, 'square', { bakeryId, connectionId }), view: await view() }
    case 'disconnect': return { ...await disconnect(store, connections, actor, 'square', { bakeryId }), view: await view() }
    case 'locations': return { locations: await squareLocations(store, connections, actor, bakeryId) }
    case 'preview': return { preview: await previewSquareSync(store, connections, actor, parseSyncInput(body), bakeryId) }
    case 'import': return confirmSquareSync(store, connections, actor, parseSyncInput(body), bakeryId)
    default: {
      const exhaustive: never = action
      return exhaustive
    }
  }
}

export async function POST(request: Request) {
  try {
    if (request.headers.get('content-type')?.split(';')[0] !== 'application/json' || request.headers.get('sec-fetch-site') === 'cross-site') {
      throw new WorkspaceForbiddenError('Use the Connected Accounts page to do this.')
    }
    const body = await readJsonBody(request, 100_000)
    const input = body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : {}
    const action = ACTIONS.find(entry => entry === input.action)
    if (!action) throw new WorkspaceValidationError(['Choose what to do with this connection.'])
    return NextResponse.json(await run(action, input), { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    return connectionErrorResponse(error)
  }
}
