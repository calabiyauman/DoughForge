import { NextResponse } from 'next/server'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { getWorkspaceSnapshot, importSalesCsv } from '@/lib/workspace/service'
import { parseBakeryId, parseSalesCsv } from '@/lib/workspace/validation'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'

export async function GET(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const bakeryId = parseBakeryId(new URL(request.url).searchParams.get('bakeryId'))
    const store = await getMongoWorkspaceStore()
    const snapshot = await getWorkspaceSnapshot(store, actor, bakeryId)
    return NextResponse.json({ sales: snapshot?.sales ?? [] })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const body = await readJsonBody(request)
    const rows = parseSalesCsv(body)
    const bakeryId = parseBakeryId(
      body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>).bakeryId : undefined
    )
    const store = await getMongoWorkspaceStore()
    const sales = await importSalesCsv(store, actor, rows, bakeryId)
    return NextResponse.json({ sales }, { status: 201 })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
