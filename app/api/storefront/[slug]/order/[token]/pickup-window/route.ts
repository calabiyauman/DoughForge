import { NextResponse } from 'next/server'
import { changePublicPickupWindow, orderLinkKeys } from '@/lib/payments/orderStatus'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { WorkspaceConfigError } from '@/lib/workspace/errors'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { parseStorefrontSlug } from '@/lib/workspace/validation'

export const runtime = 'nodejs'
export async function POST(request: Request, { params }: { params: { slug: string; token: string } }) {
  try {
    if (!isWorkspaceConfigured()) throw new WorkspaceConfigError()
    const body = await readJsonBody(request, 4096) as { pickupWindow?: unknown } | null
    const order = await changePublicPickupWindow(await getMongoWorkspaceStore(), parseStorefrontSlug(params.slug), params.token, orderLinkKeys().secret, body?.pickupWindow)
    return NextResponse.json({ order }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) { return workspaceErrorResponse(error) }
}
