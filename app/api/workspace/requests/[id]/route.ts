import { NextResponse } from 'next/server'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { updateShopRequestStatus } from '@/lib/workspace/service'
import { parseBakeryId, parseRequestStatus } from '@/lib/workspace/validation'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    const actor = await requireWorkspaceActor()
    const body = await readJsonBody(request)
    const status = parseRequestStatus(
      body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>).status : undefined
    )
    const bakeryId = parseBakeryId(
      body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>).bakeryId : undefined
    )
    const store = await getMongoWorkspaceStore()
    const shopRequest = await updateShopRequestStatus(store, actor, params.id, status, bakeryId)
    return NextResponse.json({ request: shopRequest })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
