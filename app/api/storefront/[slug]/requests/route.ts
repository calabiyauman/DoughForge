import { NextResponse } from 'next/server'
import { orderLinkKeys, receiptStatusPath } from '@/lib/payments/orderStatus'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { toPublicShopRequestReceipt } from '@/lib/workspace/profile'
import { createPublicShopRequest } from '@/lib/workspace/service'
import { parseShopRequestInput, parseStorefrontSlug } from '@/lib/workspace/validation'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'
import { WorkspaceConfigError } from '@/lib/workspace/errors'

export const runtime = 'nodejs'

export async function POST(request: Request, { params }: { params: { slug: string } }) {
  try {
    if (!isWorkspaceConfigured()) {
      throw new WorkspaceConfigError()
    }
    const slug = parseStorefrontSlug(params.slug)
    const input = parseShopRequestInput(await readJsonBody(request))
    const store = await getMongoWorkspaceStore()
    const shopRequest = await createPublicShopRequest(store, slug, input)
    // The request is saved, so a problem here must not look like a failure.
    const statusPath = await receiptStatusPath(store, slug, shopRequest, orderLinkKeys()).catch(() => null)
    return NextResponse.json({ request: toPublicShopRequestReceipt(shopRequest), ...(statusPath && { statusPath }) }, { status: 201 })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
