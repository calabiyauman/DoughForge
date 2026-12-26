import { NextResponse } from 'next/server'
import { PUBLIC_ANALYTICS_ACK } from '@/lib/workspace/analytics'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { WorkspaceConfigError } from '@/lib/workspace/errors'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { recordPublicAnalyticsEvent } from '@/lib/workspace/service'
import { getWorkspaceActor } from '@/lib/workspace/session'
import { parsePublicAnalyticsIntake } from '@/lib/workspace/validation'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  try {
    if (!isWorkspaceConfigured()) {
      throw new WorkspaceConfigError()
    }
    const input = parsePublicAnalyticsIntake(await readJsonBody(request))
    const actor = await getWorkspaceActor()
    const store = await getMongoWorkspaceStore()
    await recordPublicAnalyticsEvent(store, input, actor)
    return NextResponse.json(PUBLIC_ANALYTICS_ACK, { status: 201 })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
