import { NextResponse } from 'next/server'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { previewAiContextImport } from '@/lib/workspace/service'
import { parseBakeryId } from '@/lib/workspace/validation'
import { bakeryIdFromAiContextBody, readAiContextImportRequest } from '@/lib/workspace/aiContextHttp'
import { workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const contentType = request.headers.get('content-type') || ''
    const cloned = request.clone()
    const input = await readAiContextImportRequest(request)
    let bakeryIdValue: unknown
    if (contentType.includes('multipart/form-data')) {
      bakeryIdValue = (await cloned.formData()).get('bakeryId')
    } else {
      bakeryIdValue = bakeryIdFromAiContextBody(await cloned.json().catch(() => null))
    }
    const bakeryId = parseBakeryId(typeof bakeryIdValue === 'string' ? bakeryIdValue : undefined)
    const store = await getMongoWorkspaceStore()
    const preview = await previewAiContextImport(store, actor, input, bakeryId)
    return NextResponse.json({ preview })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
