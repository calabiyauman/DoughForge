import { NextResponse } from 'next/server'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { exportBakeryBackup } from '@/lib/workspace/service'
import { parseBakeryId } from '@/lib/workspace/validation'
import { workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'

export async function GET(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const bakeryId = parseBakeryId(new URL(request.url).searchParams.get('bakeryId'))
    const store = await getMongoWorkspaceStore()
    const snapshot = await exportBakeryBackup(store, actor, bakeryId)
    return new NextResponse(JSON.stringify({ snapshot }, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': 'attachment; filename="bakery-backup.json"',
      },
    })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
