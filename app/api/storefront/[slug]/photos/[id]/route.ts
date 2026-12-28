import { NextResponse } from 'next/server'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { getPublicStorefrontPhoto } from '@/lib/workspace/service'
import { parseStorefrontSlug } from '@/lib/workspace/validation'
import { workspaceErrorResponse } from '@/lib/workspace/http'
import { WorkspaceConfigError } from '@/lib/workspace/errors'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(_request: Request, { params }: { params: { slug: string; id: string } }) {
  try {
    if (!isWorkspaceConfigured()) {
      throw new WorkspaceConfigError()
    }
    const slug = parseStorefrontSlug(params.slug)
    const store = await getMongoWorkspaceStore()
    const stored = await getPublicStorefrontPhoto(store, slug, params.id)
    return new NextResponse(Buffer.from(stored.bytes), {
      status: 200,
      headers: {
        'Content-Type': stored.photo.contentType,
        'Cache-Control': 'public, max-age=300',
        'Content-Length': String(stored.photo.byteSize),
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
