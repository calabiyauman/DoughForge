import { NextResponse } from 'next/server'
import { loadSettings, readSettingsRequest, saveSettings } from '@/lib/business-settings/service'
import { settingsStore } from '@/lib/business-settings/store'
import { WorkspaceError } from '@/lib/workspace/errors'
import { getMongoDb } from '@/lib/workspace/mongo'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { requireWorkspaceActor } from '@/lib/workspace/session'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const headers = { 'Cache-Control': 'private, no-store' }

async function settings(request?: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const body = request ? await readSettingsRequest(request) : null
    const store = await getMongoWorkspaceStore()
    const profiles = settingsStore(await getMongoDb())
    const result = request
      ? await saveSettings(store, profiles, actor, body)
      : await loadSettings(store, profiles, actor)
    return NextResponse.json(result, { headers })
  } catch (error) {
    // Never log request data or driver errors that might include business details.
    const failure = error instanceof WorkspaceError ? error : new WorkspaceError(500, 'settings_failed', 'Business settings are unavailable.')
    return NextResponse.json({ error: failure.message, code: failure.code }, { status: failure.status, headers })
  }
}

export function GET() {
  return settings()
}

export function PUT(request: Request) {
  return settings(request)
}
