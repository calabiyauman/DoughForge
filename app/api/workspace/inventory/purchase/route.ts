import { NextResponse } from 'next/server'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { recordIngredientPurchase } from '@/lib/workspace/service'
import { parseBakeryId, parseInventoryEventInput } from '@/lib/workspace/validation'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const body = await readJsonBody(request)
    const record = body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : {}
    const input = parseInventoryEventInput({ ...record, kind: 'purchase' })
    const bakeryId = parseBakeryId(
      body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>).bakeryId : undefined
    )
    const store = await getMongoWorkspaceStore()
    const result = await recordIngredientPurchase(store, actor, input, bakeryId)
    return NextResponse.json(result, { status: 201 })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
