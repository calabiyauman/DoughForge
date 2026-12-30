import { NextResponse } from 'next/server'
import { WorkspaceValidationError } from '@/lib/workspace/errors'
import { workspaceErrorResponse } from '@/lib/workspace/http'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { removeBakeryLogo, saveBakeryLogo } from '@/lib/workspace/service'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { parseBakeryId, parseCatalogPhotoUpload } from '@/lib/workspace/validation'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const form = await request.formData()
    const file = form.get('file')
    if (!(file instanceof File)) throw new WorkspaceValidationError(['Choose a picture first.'])
    const upload = parseCatalogPhotoUpload(file.type, new Uint8Array(await file.arrayBuffer()))
    const photo = await saveBakeryLogo(await getMongoWorkspaceStore(), actor, upload, parseBakeryId(form.get('bakeryId')))
    return NextResponse.json({ photo }, { status: 201 })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}

export async function DELETE(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    await removeBakeryLogo(await getMongoWorkspaceStore(), actor, parseBakeryId(new URL(request.url).searchParams.get('bakeryId')))
    return NextResponse.json({ removed: true })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
