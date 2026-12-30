import { NextResponse } from 'next/server'
import { readSitePage } from '@/lib/business-settings/server'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { previewWebsiteImport } from '@/lib/workspace/service'
import { parseBakeryId, parseWebsiteImportInput } from '@/lib/workspace/validation'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const body = await readJsonBody(request)
    const input = parseWebsiteImportInput(body)
    const bakeryId = parseBakeryId(
      body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>).bakeryId : undefined
    )
    const store = await getMongoWorkspaceStore()
    const preview = await previewWebsiteImport(store, actor, input, bakeryId, process.env, readSitePage)
    return NextResponse.json({ preview })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
