import { NextResponse } from 'next/server'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { MAX_SALES_REQUEST_BYTES } from '@/lib/workspace/salesCsv'
import { parseSalesImportInput } from '@/lib/workspace/salesImport'
import { previewSalesImport } from '@/lib/workspace/service'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const input = parseSalesImportInput(await readJsonBody(request, MAX_SALES_REQUEST_BYTES))
    const store = await getMongoWorkspaceStore()
    return NextResponse.json({ preview: await previewSalesImport(store, actor, input) })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
