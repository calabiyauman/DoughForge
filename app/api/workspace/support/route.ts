import { NextResponse } from 'next/server'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { getMongoDb } from '@/lib/workspace/mongo'
import { getWorkspaceHealth } from '@/lib/workspace/health'
import { getBakerySupportView } from '@/lib/workspace/service'
import { parseBakeryId } from '@/lib/workspace/validation'
import { workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const bakeryId = parseBakeryId(new URL(request.url).searchParams.get('bakeryId'))
    const health = await getWorkspaceHealth(async () => {
      const db = await getMongoDb()
      await db.command({ ping: 1 })
    })
    const store = await getMongoWorkspaceStore()
    const support = await getBakerySupportView(store, actor, health, bakeryId)
    return NextResponse.json({ support })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
