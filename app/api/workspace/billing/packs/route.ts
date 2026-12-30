import { NextResponse } from 'next/server'
import { getMongoBillingStore } from '@/lib/billing/mongoStore'
import { parsePackPurchaseInput, startCreditPackCheckout } from '@/lib/billing/service'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { parseBakeryId } from '@/lib/workspace/validation'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const body = await readJsonBody(request)
    const bakeryId = parseBakeryId(
      body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>).bakeryId : undefined
    )
    const store = await getMongoWorkspaceStore()
    const billing = await getMongoBillingStore()
    const checkout = await startCreditPackCheckout(store, billing, actor, parsePackPurchaseInput(body), bakeryId)
    return NextResponse.json(checkout, { status: 201 })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
