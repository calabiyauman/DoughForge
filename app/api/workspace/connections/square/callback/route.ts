import { bakeryConnections } from '@/lib/connections/server'
import { finishConnection, type CallbackResult } from '@/lib/connections/service'
import { WorkspaceAuthError } from '@/lib/workspace/errors'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { requireWorkspaceSession } from '@/lib/workspace/session'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

// A fixed path, so neither the request's host nor Square's reply decides where this goes.
function leave(path: string) {
  return new Response(null, { status: 303, headers: { Location: path, 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' } })
}

export async function GET(request: Request) {
  let result: CallbackResult
  try {
    const signedIn = await requireWorkspaceSession()
    const reply = new URL(request.url).searchParams
    const read = (name: string) => (reply.get(name) ?? '').slice(0, 2_000)
    result = await finishConnection(await getMongoWorkspaceStore(), await bakeryConnections(), signedIn, 'square', {
      state: read('state'), code: read('code'), error: read('error'),
    })
  } catch (error) {
    if (error instanceof WorkspaceAuthError) return leave('/sign-in?next=/workspace/connections')
    console.error('Square callback failed:', error instanceof Error ? error.name : 'unknown')
    result = 'failed'
  }
  return leave(`/workspace/connections?square=${result}`)
}
