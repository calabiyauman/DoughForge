import { bakeryConnections } from '@/lib/connections/server'
import { renewDueConnections } from '@/lib/connections/service'
import { isScheduledRequest } from '@/lib/trends/eventSchedule'
import { isWorkspaceConfigured } from '@/lib/workspace/config'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(request: Request) {
  if (!isScheduledRequest(request, process.env.CRON_SECRET)) {
    return new Response('Unauthorized', { status: 401 })
  }
  if (!isWorkspaceConfigured()) return new Response('Workspace unavailable', { status: 503 })
  try {
    // Counts only: no bakery, account or token.
    const result = await renewDueConnections(await bakeryConnections())
    return Response.json(result, { status: result.failed || result.remaining ? 503 : 200, headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('Connection renewal failed:', error instanceof Error ? error.name : 'unknown')
    return new Response('Renewal failed', { status: 503 })
  }
}
