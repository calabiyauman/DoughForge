import { NextResponse } from 'next/server'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { uploadCatalogPhoto } from '@/lib/workspace/service'
import { parseBakeryId, parseCatalogPhotoUpload } from '@/lib/workspace/validation'
import { workspaceErrorResponse } from '@/lib/workspace/http'
import { WorkspaceValidationError } from '@/lib/workspace/errors'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const form = await request.formData()
    const file = form.get('file')
    if (!(file instanceof File)) {
      throw new WorkspaceValidationError(['Choose a photo file to upload.'])
    }
    const upload = parseCatalogPhotoUpload(file.type, new Uint8Array(await file.arrayBuffer()), form.get('caption'))
    const bakeryId = parseBakeryId(form.get('bakeryId'))
    const store = await getMongoWorkspaceStore()
    const photo = await uploadCatalogPhoto(store, actor, upload, bakeryId)
    return NextResponse.json({ photo }, { status: 201 })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
