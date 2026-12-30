import { NextResponse } from 'next/server'
import { orderEmails } from '@/lib/orderEmail/server'
import { changeOrderStatus } from '@/lib/orderEmail/service'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { parseBakeryId, parseRequestStatus } from '@/lib/workspace/validation'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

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
    // Without the fingerprint of a reviewed email, nothing is sent.
    const fingerprint = (body as Record<string, unknown>).emailFingerprint
    return NextResponse.json(await changeOrderStatus(store, actor, orderEmails, params.id, status, { bakeryId, fingerprint }))
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
