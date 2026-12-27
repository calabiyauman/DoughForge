import { NextResponse } from 'next/server'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { getBakeryAiContextPack } from '@/lib/workspace/service'
import { parseBakeryId } from '@/lib/workspace/validation'
import { workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const bakeryId = parseBakeryId(new URL(request.url).searchParams.get('bakeryId'))
    const store = await getMongoWorkspaceStore()
    const aiContext = await getBakeryAiContextPack(store, actor, bakeryId)
    return NextResponse.json({ aiContext })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
