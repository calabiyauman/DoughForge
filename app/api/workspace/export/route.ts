import { NextResponse } from 'next/server'
import { settingsStore } from '@/lib/business-settings/store'
import { connectionStore } from '@/lib/connections/store'
import { placeLinks } from '@/lib/google-places/store'
import { socialStore } from '@/lib/social/store'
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
    const db = await getMongoDb()
    const businessSettings = await settingsStore(db).read(backup.bakery.id)
    const googlePlaceId = await placeLinks(db).read(backup.bakery.id)
    const connectedDetails = (await connectionStore(db).list(backup.bakery.id))
      .flatMap(({ provider, details }) => details ? [{ provider, ...details }] : [])
    const facebookPage = await socialStore(db).export(backup.bakery.id)
    return new NextResponse(JSON.stringify({ ...backup, businessSettings, googlePlaceId, connectedDetails, facebookPage }, null, 2), {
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
