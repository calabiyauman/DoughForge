import { bakeryConnections } from '@/lib/connections/server'
import { connectionErrorResponse } from '@/lib/connections/http'
import { openSocial } from '@/lib/social/posts'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { parseBakeryId } from '@/lib/workspace/validation'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const STREAM_MS = 50_000
const TICK_MS = 1_000

export async function GET(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    if (request.headers.get('sec-fetch-site') === 'cross-site') {
      return new Response('Forbidden', { status: 403, headers: { 'Cache-Control': 'no-store' } })
    }
    const bakeryId = parseBakeryId(new URL(request.url).searchParams.get('bakeryId'))
    const social = await openSocial(await getMongoWorkspaceStore(), await bakeryConnections(), actor, bakeryId)
    const encoder = new TextEncoder()
    let closed = false
    const stream = new ReadableStream({
      async start(controller) {
        const send = (chunk: string) => {
          if (!closed) controller.enqueue(encoder.encode(chunk))
        }
        send(': connected\n\n')
        let last = (await social.store.pulse(social.bakeryId))?.seq ?? 0
        const started = Date.now()
        try {
          while (!closed && Date.now() - started < STREAM_MS) {
            await new Promise(resolve => setTimeout(resolve, TICK_MS))
            if (closed) break
            const seq = (await social.store.pulse(social.bakeryId))?.seq ?? 0
            if (seq !== last) {
              last = seq
              send(`event: inbox\ndata: ${JSON.stringify({ seq })}\n\n`)
            } else {
              send(': ping\n\n')
            }
          }
        } finally {
          closed = true
          controller.close()
        }
      },
      cancel() { closed = true },
    })
    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'private, no-store',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    })
  } catch (error) {
    return connectionErrorResponse(error)
  }
}
