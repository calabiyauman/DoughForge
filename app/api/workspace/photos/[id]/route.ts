import { NextResponse } from 'next/server'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { getCatalogPhotoForActor } from '@/lib/workspace/service'
import { parseBakeryId } from '@/lib/workspace/validation'
import { workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'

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
      },
    })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
