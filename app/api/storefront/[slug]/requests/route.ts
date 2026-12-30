import { NextResponse } from 'next/server'
import { orderLinkKeys, receiptStatusPath } from '@/lib/payments/orderStatus'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { toPublicShopRequestReceipt } from '@/lib/workspace/profile'
import { createPublicShopRequest } from '@/lib/workspace/service'
import { parseShopRequestInput, parseStorefrontSlug } from '@/lib/workspace/validation'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'
import { WorkspaceConfigError } from '@/lib/workspace/errors'
import { getMongoDb } from '@/lib/workspace/mongo'
import { orderEmails } from '@/lib/orderEmail/server'
import { sendAutomaticOrderConfirmation } from '@/lib/orderEmail/service'
import { takeAutomaticRecipient } from '@/lib/orderEmail/mongo'

export const runtime = 'nodejs'
export const maxDuration = 30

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
    const keys = orderLinkKeys()
    const statusPath = await receiptStatusPath(store, slug, shopRequest, keys).catch(() => null)
    const confirmationEmail = shopRequest.status === 'confirmed'
      ? await orderEmails().then(emails => sendAutomaticOrderConfirmation(store, emails, shopRequest, async () => takeAutomaticRecipient(await getMongoDb(), shopRequest.bakeryId, shopRequest.email, keys.secret))).catch(() => null)
      : null
    return NextResponse.json({ request: toPublicShopRequestReceipt(shopRequest), ...(statusPath && { statusPath }), ...(confirmationEmail && { confirmationEmail: confirmationEmail.state }) }, { status: 201 })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
