import { NextResponse } from 'next/server'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { updateCatalogItem } from '@/lib/workspace/service'
import { parseBakeryId, parseCatalogItemInput } from '@/lib/workspace/validation'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    const actor = await requireWorkspaceActor()
    const body = await readJsonBody(request)
    const input = parseCatalogItemInput(body)
    // parseCatalogItemInput has already refused anything that isn't an object.
    const { bakeryId: requestedBakery, expectedUpdatedAt } = body as Record<string, unknown>
    const bakeryId = parseBakeryId(requestedBakery)
    const expected = typeof expectedUpdatedAt === 'string' ? { updatedAt: expectedUpdatedAt } : undefined
    const store = await getMongoWorkspaceStore()
    const item = await updateCatalogItem(store, actor, params.id, input, bakeryId, expected)
    return NextResponse.json({ item })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
