import { NextResponse } from 'next/server'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { deletePhoto, describePhoto, getCatalogPhotoForActor } from '@/lib/workspace/service'
import { parseBakeryId, parseBodyBakeryId, parsePhotoCaption } from '@/lib/workspace/validation'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: { params: { id: string } }) {
  try {
    const actor = await requireWorkspaceActor()
    const bakeryId = parseBakeryId(new URL(request.url).searchParams.get('bakeryId'))
    const store = await getMongoWorkspaceStore()
    const stored = await getCatalogPhotoForActor(store, actor, params.id, bakeryId)
    return new NextResponse(Buffer.from(stored.bytes), {
      status: 200,
      headers: {
        'Content-Type': stored.photo.contentType,
        'Cache-Control': 'private, no-store',
        'Content-Length': String(stored.photo.byteSize),
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    const actor = await requireWorkspaceActor()
    const body = await readJsonBody(request)
    const photo = await describePhoto(await getMongoWorkspaceStore(), actor, params.id, parsePhotoCaption((body as { caption?: unknown } | null)?.caption), parseBodyBakeryId(body))
    return NextResponse.json({ photo })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  try {
    const actor = await requireWorkspaceActor()
    const bakeryId = parseBakeryId(new URL(request.url).searchParams.get('bakeryId'))
    await deletePhoto(await getMongoWorkspaceStore(), actor, params.id, bakeryId)
    return NextResponse.json({ deleted: true })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
