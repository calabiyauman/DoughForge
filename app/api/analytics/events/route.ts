import { NextResponse } from 'next/server'
import { isSameOrigin, readSmallJson } from '@/lib/admin/request'
import { isSiteOwner } from '@/lib/earlyAccess/gate'
import { PUBLIC_ANALYTICS_ACK } from '@/lib/workspace/analytics'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { WorkspaceConfigError, WorkspaceForbiddenError } from '@/lib/workspace/errors'
import { workspaceErrorResponse } from '@/lib/workspace/http'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { isBot, visitFrom } from '@/lib/workspace/pageVisit'
import { recordPublicAnalyticsEvent } from '@/lib/workspace/service'
import { getWorkspaceActor } from '@/lib/workspace/session'
import { parsePublicAnalyticsIntake } from '@/lib/workspace/validation'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    if (!isWorkspaceConfigured()) {
      throw new WorkspaceConfigError()
    }
    if (!isSameOrigin(request)) throw new WorkspaceForbiddenError('Page views are counted from DoughForge pages only.')
    const body = await readSmallJson(request, 2_048)
    const input = parsePublicAnalyticsIntake(body)
    // Not visits, so nothing is saved.
    const skipped = () => new NextResponse(null, { status: 204 })
    if (isBot(request.headers.get('user-agent')) || /^\/admin(\/|$)/.test(input.path)) return skipped()
    const actor = await getWorkspaceActor()
    if (isSiteOwner(actor?.userId)) return skipped()
    if (body && typeof body === 'object' && 'visit' in body) input.visit = visitFrom(body.visit, request)
    const store = await getMongoWorkspaceStore()
    await recordPublicAnalyticsEvent(store, input, actor)
    return NextResponse.json(PUBLIC_ANALYTICS_ACK, { status: 201 })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
