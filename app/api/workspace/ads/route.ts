import { NextResponse } from 'next/server'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { getBakeryAdsSettings, listBakeryAdSpend, updateBakeryAdsSettings } from '@/lib/workspace/service'
import { parseBakeryAdsInput, parseBakeryId } from '@/lib/workspace/validation'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const bakeryId = parseBakeryId(new URL(request.url).searchParams.get('bakeryId'))
    const store = await getMongoWorkspaceStore()
    const ads = await getBakeryAdsSettings(store, actor, bakeryId)
    const adSpend = await listBakeryAdSpend(store, actor, bakeryId)
    return NextResponse.json({ ads, adSpend })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}

export async function PATCH(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const body = await readJsonBody(request)
    const input = parseBakeryAdsInput(body)
    const bakeryId = parseBakeryId(
      body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>).bakeryId : undefined
    )
    const store = await getMongoWorkspaceStore()
    const bakery = await updateBakeryAdsSettings(store, actor, input, bakeryId)
    return NextResponse.json({ ads: bakery.ads })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
