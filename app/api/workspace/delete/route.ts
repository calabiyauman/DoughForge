import { NextResponse } from 'next/server'
import { bakeryConnections } from '@/lib/connections/server'
import { closeBakeryConnections } from '@/lib/connections/service'
import { getMongoBillingStore } from '@/lib/billing/mongoStore'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { deleteBakeryTenant } from '@/lib/workspace/service'
import { parseBakeryDeletionInput, parseBakeryId } from '@/lib/workspace/validation'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const body = await readJsonBody(request)
    const input = parseBakeryDeletionInput(body)
    const bakeryId = parseBakeryId(
      body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>).bakeryId : undefined
    )
    const store = await getMongoWorkspaceStore()
    const result = await deleteBakeryTenant(store, actor, input, bakeryId,
      async (id, userId) => closeBakeryConnections(await bakeryConnections(), id, userId))
    const billing = await getMongoBillingStore()
    await billing.purgeBakery(result.bakeryId)
    return NextResponse.json(result)
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
