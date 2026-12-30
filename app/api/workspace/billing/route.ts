import { NextResponse } from 'next/server'
import { getMongoBillingStore } from '@/lib/billing/mongoStore'
import { getBakeryBilling } from '@/lib/billing/service'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { parseBakeryId } from '@/lib/workspace/validation'
import { workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const bakeryId = parseBakeryId(new URL(request.url).searchParams.get('bakeryId'))
    const store = await getMongoWorkspaceStore()
    const billing = await getMongoBillingStore()
    return NextResponse.json(await getBakeryBilling(store, billing, actor, bakeryId))
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
