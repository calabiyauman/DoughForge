import { NextResponse } from 'next/server'
import { importForOnboarding } from '@/lib/business-settings/importProfile'
import { publicNetwork } from '@/lib/business-settings/publicFetch'
import { importLimits } from '@/lib/business-settings/server'
import { readSettingsRequest } from '@/lib/business-settings/service'
import { WorkspaceError, WorkspaceForbiddenError } from '@/lib/workspace/errors'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { requireWorkspaceActor } from '@/lib/workspace/session'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' }

// Finds details for someone setting up their bakery. Nothing is saved here.
export async function POST(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    if (request.headers.get('sec-fetch-site') === 'cross-site') throw new WorkspaceForbiddenError()
    const body = await readSettingsRequest(request)
    const services = { store: await getMongoWorkspaceStore(), limits: await importLimits(), network: publicNetwork }
    return NextResponse.json(await importForOnboarding(services, actor, body), { headers })
  } catch (error) {
    if (!(error instanceof WorkspaceError)) console.error('Setup import failed:', error instanceof Error ? error.name : 'unknown')
    const failure = error instanceof WorkspaceError ? error : new WorkspaceError(500, 'import_failed', 'We couldn’t read your website. Try again in a few minutes.')
    return NextResponse.json({ error: failure.message, code: failure.code }, { status: failure.status, headers })
  }
}
