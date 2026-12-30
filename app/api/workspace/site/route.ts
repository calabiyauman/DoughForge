import { NextResponse } from 'next/server'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { updateBakerySiteSettings } from '@/lib/workspace/service'
import { parseBakeryId, parseBakerySiteInput } from '@/lib/workspace/validation'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function PATCH(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const body = await readJsonBody(request)
    const input = parseBakerySiteInput(body)
    const bakeryId = parseBakeryId(
      body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>).bakeryId : undefined
    )
    const store = await getMongoWorkspaceStore()
    const bakery = await updateBakerySiteSettings(store, actor, input, bakeryId)
    return NextResponse.json({ bakery })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
