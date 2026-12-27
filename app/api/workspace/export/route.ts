import { NextResponse } from 'next/server'
import { settingsStore } from '@/lib/business-settings/store'
import { getMongoDb } from '@/lib/workspace/mongo'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { exportBakeryBackup } from '@/lib/workspace/service'
import { parseBakeryId } from '@/lib/workspace/validation'
import { workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const bakeryId = parseBakeryId(new URL(request.url).searchParams.get('bakeryId'))
    const store = await getMongoWorkspaceStore()
    const backup = await exportBakeryBackup(store, actor, bakeryId)
    const businessSettings = await settingsStore(await getMongoDb()).read(backup.bakery.id)
    return new NextResponse(JSON.stringify({ ...backup, businessSettings }, null, 2), {
      status: 200,
      headers: {
        'Cache-Control': 'private, no-store',
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': 'attachment; filename="bakery-backup.json"',
      },
    })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
