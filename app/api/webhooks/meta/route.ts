import { metaConfig } from '@/lib/connections/meta'
import { bakeryConnections } from '@/lib/connections/server'
import { receiveMetaEvents, sameSecret, signedByMeta } from '@/lib/social/webhook'
import { isWorkspaceConfigured } from '@/lib/workspace/config'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const headers = { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' }
const reply = (body: string, status = 200) => new Response(body, { status, headers })
const MAX_BYTES = 1_000_000

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams
  const expected = process.env.META_WEBHOOK_VERIFY_TOKEN?.trim() ?? ''
  if (query.get('hub.mode') !== 'subscribe' || !sameSecret(query.get('hub.verify_token') ?? '', expected)) return reply('Forbidden', 403)
  return reply((query.get('hub.challenge') ?? '').slice(0, 200))
}

export async function POST(request: Request) {
  const config = metaConfig('facebook')
  if (!config || !isWorkspaceConfigured()) return reply('Unavailable', 503)
  if (Number(request.headers.get('content-length')) > MAX_BYTES) return reply('Too large', 413)
  const body = Buffer.from(await request.arrayBuffer())
  if (body.length > MAX_BYTES) return reply('Too large', 413)
  if (!signedByMeta(body, request.headers.get('x-hub-signature-256') ?? '', config.secret)) return reply('Forbidden', 403)
  try {
    const connections = await bakeryConnections()
    if (!connections.social || connections.paused) return reply('Unavailable', 503)
    await receiveMetaEvents(connections, body.toString('utf8'))
    return reply('EVENT_RECEIVED')
  } catch (error) {
    console.error('Meta webhook failed:', error instanceof Error ? error.name : 'unknown')
    return reply('Try again', 503)
  }
}
