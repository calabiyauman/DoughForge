import { NextResponse } from 'next/server'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { MAX_SALES_REQUEST_BYTES } from '@/lib/workspace/salesCsv'
import { parseSalesImportInput, parseSalesLocation } from '@/lib/workspace/salesImport'
import { confirmSalesImport, getWorkspaceSnapshot, setSalesImportLocation } from '@/lib/workspace/service'
import { parseBakeryId } from '@/lib/workspace/validation'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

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

export async function PATCH(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const body = await readJsonBody(request)
    const input = parseSalesLocation(body)
    const bakeryId = parseBakeryId((body as Record<string, unknown>).bakeryId)
    await setSalesImportLocation(await getMongoWorkspaceStore(), actor, input, bakeryId)
    return NextResponse.json({ ok: true })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const body = await readJsonBody(request, MAX_SALES_REQUEST_BYTES)
    const input = parseSalesImportInput(body)
    const bakeryId = parseBakeryId((body as Record<string, unknown>).bakeryId)
    const store = await getMongoWorkspaceStore()
    const { sales, skipped } = await confirmSalesImport(store, actor, input, bakeryId)
    return NextResponse.json({ imported: sales.length, skipped, sales: sales.slice(0, 50) }, { status: 201 })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
