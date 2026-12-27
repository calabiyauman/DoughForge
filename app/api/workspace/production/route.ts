import { NextResponse } from 'next/server'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { getProductionList } from '@/lib/workspace/service'
import { parseBakeryId, parseProductionDate, parseProductionLocationId } from '@/lib/workspace/validation'
import { workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const url = new URL(request.url)
    const bakeryId = parseBakeryId(url.searchParams.get('bakeryId'))
    const date = parseProductionDate(url.searchParams.get('date'))
    const locationId = parseProductionLocationId(url.searchParams.get('locationId'))
    const store = await getMongoWorkspaceStore()
    const production = await getProductionList(store, actor, date, bakeryId, locationId)
    return NextResponse.json({ production })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
