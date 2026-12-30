import { NextResponse } from 'next/server'
import { getWorkspaceActor, requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { getWorkspaceSnapshot, saveCampaignDraft } from '@/lib/workspace/service'
import { parseBakeryId, parseCampaignDraftInput } from '@/lib/workspace/validation'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'
import { WorkspaceAuthError } from '@/lib/workspace/errors'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const actor = await getWorkspaceActor()
    if (!actor) throw new WorkspaceAuthError()
    const bakeryId = parseBakeryId(new URL(request.url).searchParams.get('bakeryId'))
    const store = await getMongoWorkspaceStore()
    const snapshot = await getWorkspaceSnapshot(store, actor, bakeryId)
    return NextResponse.json({ campaigns: snapshot?.campaigns ?? [] })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const body = await readJsonBody(request)
    const input = parseCampaignDraftInput(body)
    const bakeryId = parseBakeryId(
      body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>).bakeryId : undefined
    )
    const store = await getMongoWorkspaceStore()
    const campaign = await saveCampaignDraft(store, actor, input, { bakeryId })
    return NextResponse.json({ campaign }, { status: 201 })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
