import { NextResponse } from 'next/server'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { recordInvoiceDeposit } from '@/lib/workspace/service'
import { parseBakeryId, parseInvoiceDepositInput } from '@/lib/workspace/validation'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request, { params }: { params: { id: string } }) {
  try {
    const actor = await requireWorkspaceActor()
    const body = await readJsonBody(request)
    const input = parseInvoiceDepositInput(body)
    const bakeryId = parseBakeryId(
      body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>).bakeryId : undefined
    )
    const store = await getMongoWorkspaceStore()
    const invoice = await recordInvoiceDeposit(store, actor, params.id, input.amountCents, bakeryId)
    return NextResponse.json({ invoice })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
