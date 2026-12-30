import { NextResponse } from 'next/server'
import { getPaymentHandles, savePaymentHandles } from '@/lib/payments/service'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { assertSameSiteJson } from '@/lib/workspace/sameSite'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { parseBakeryId, parseBodyBakeryId } from '@/lib/workspace/validation'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const headers = { 'Cache-Control': 'private, no-store' }

export async function GET(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const bakeryId = parseBakeryId(new URL(request.url).searchParams.get('bakeryId'))
    return NextResponse.json({ payments: await getPaymentHandles(await getMongoWorkspaceStore(), actor, bakeryId) }, { headers })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}

export async function PATCH(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    assertSameSiteJson(request)
    const body = await readJsonBody(request, 4_096)
    const payments = await savePaymentHandles(await getMongoWorkspaceStore(), actor, body, parseBodyBakeryId(body))
    return NextResponse.json({ payments }, { headers })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
