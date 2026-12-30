import { NextResponse } from 'next/server'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { updateCatalogLocationCapacities } from '@/lib/workspace/service'
import { parseBakeryId, parseLocationCapacityUpdate } from '@/lib/workspace/validation'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    const actor = await requireWorkspaceActor()
    const body = await readJsonBody(request)
    const locationCapacities = parseLocationCapacityUpdate(body)
    const bakeryId = parseBakeryId(
      body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>).bakeryId : undefined
    )
    const store = await getMongoWorkspaceStore()
    const item = await updateCatalogLocationCapacities(store, actor, params.id, locationCapacities, bakeryId)
    return NextResponse.json({ item })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
