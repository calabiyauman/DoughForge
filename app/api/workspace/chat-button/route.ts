import { NextResponse } from 'next/server'
import { saveChatButton } from '@/lib/social/chat'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { assertSameSiteJson } from '@/lib/workspace/sameSite'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { parseBodyBakeryId } from '@/lib/workspace/validation'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function PATCH(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    assertSameSiteJson(request)
    const body = await readJsonBody(request, 4_096)
    const on = body && typeof body === 'object' ? (body as Record<string, unknown>).on : undefined
    return NextResponse.json({ on: await saveChatButton(await getMongoWorkspaceStore(), actor, on, parseBodyBakeryId(body)) })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
