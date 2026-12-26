import { NextResponse } from 'next/server'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { getPublicStorefront } from '@/lib/workspace/service'
import { parseStorefrontSlug } from '@/lib/workspace/validation'
import { workspaceErrorResponse } from '@/lib/workspace/http'
import { WorkspaceConfigError } from '@/lib/workspace/errors'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(_request: Request, { params }: { params: { slug: string } }) {
  try {
    if (!isWorkspaceConfigured()) {
      throw new WorkspaceConfigError()
    }
    const slug = parseStorefrontSlug(params.slug)
    const store = await getMongoWorkspaceStore()
    const storefront = await getPublicStorefront(store, slug)
    return NextResponse.json({ storefront })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
