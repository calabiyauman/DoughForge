import { NextResponse } from 'next/server'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { generateCampaignDraft } from '@/lib/workspace/service'
import { parseBakeryId, parseMarketingDraftInput } from '@/lib/workspace/validation'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const body = await readJsonBody(request)
    const input = parseMarketingDraftInput(body)
    const bakeryId = parseBakeryId(
      body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>).bakeryId : undefined
    )
    const store = await getMongoWorkspaceStore()
    const draft = await generateCampaignDraft(store, actor, input, bakeryId)
    return NextResponse.json(draft, { status: 201 })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
