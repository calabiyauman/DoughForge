import { NextResponse } from 'next/server'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { deleteCampaign, getCampaignForActor, saveCampaignDraft } from '@/lib/workspace/service'
import { parseBakeryId, parseCampaignDraftInput } from '@/lib/workspace/validation'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request, context: { params: { id: string } }) {
  try {
    const actor = await requireWorkspaceActor()
    const bakeryId = parseBakeryId(new URL(request.url).searchParams.get('bakeryId'))
    const store = await getMongoWorkspaceStore()
    const campaign = await getCampaignForActor(store, actor, context.params.id, bakeryId)
    return NextResponse.json({ campaign })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}

export async function DELETE(request: Request, context: { params: { id: string } }) {
  try {
    const actor = await requireWorkspaceActor()
    const bakeryId = parseBakeryId(new URL(request.url).searchParams.get('bakeryId'))
    await deleteCampaign(await getMongoWorkspaceStore(), actor, context.params.id, bakeryId)
    return NextResponse.json({ deleted: true })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}

export async function PATCH(request: Request, context: { params: { id: string } }) {
  try {
    const actor = await requireWorkspaceActor()
    const body = await readJsonBody(request)
    const input = parseCampaignDraftInput(body)
    const bakeryId = parseBakeryId(
      body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>).bakeryId : undefined
    )
    const store = await getMongoWorkspaceStore()
    const campaign = await saveCampaignDraft(store, actor, input, {
      bakeryId,
      campaignId: context.params.id,
    })
    return NextResponse.json({ campaign })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
