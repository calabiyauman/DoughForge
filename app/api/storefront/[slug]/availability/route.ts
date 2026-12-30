import { NextResponse } from 'next/server'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { WorkspaceConfigError } from '@/lib/workspace/errors'
import { workspaceErrorResponse } from '@/lib/workspace/http'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { getPublicShopAvailability } from '@/lib/workspace/service'
import { parseStorefrontSlug } from '@/lib/workspace/validation'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: { params: { slug: string } }) {
  try {
    if (!isWorkspaceConfigured()) throw new WorkspaceConfigError()
    const query = new URL(request.url).searchParams
    const remaining = await getPublicShopAvailability(await getMongoWorkspaceStore(), parseStorefrontSlug(params.slug), query.get('date') || '', query.get('location') || '')
    return NextResponse.json({ remaining }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) { return workspaceErrorResponse(error) }
}
