import { importLimits } from '@/lib/business-settings/server'
import { readSettingsRequest } from '@/lib/business-settings/service'
import { googlePlaces, placesKey } from '@/lib/google-places/client'
import { runPlaces } from '@/lib/google-places/service'
import { mongoPlacesLimits, placeLinks } from '@/lib/google-places/store'
import { WorkspaceError, WorkspaceForbiddenError } from '@/lib/workspace/errors'
import { getMongoDb } from '@/lib/workspace/mongo'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { requireWorkspaceActor } from '@/lib/workspace/session'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' }

export async function POST(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    if (request.headers.get('origin') !== new URL(request.url).origin) throw new WorkspaceForbiddenError()
    const body = await readSettingsRequest(request)
    await importLimits()
    const db = await getMongoDb()
    const key = placesKey()
    const reply = await runPlaces({
      store: await getMongoWorkspaceStore(), client: key ? googlePlaces(key) : null, links: placeLinks(db), limits: mongoPlacesLimits(db),
    }, actor, body)
    return Response.json(reply, { headers })
  } catch (error) {
    if (!(error instanceof WorkspaceError)) console.error('Google Places failed:', error instanceof Error ? error.name : 'unknown')
    const failure = error instanceof WorkspaceError ? error : new WorkspaceError(500, 'places_failed', 'We couldn’t reach Google Maps. Try again in a few minutes.')
    return Response.json({ error: failure.message, code: failure.code }, { status: failure.status, headers })
  }
}
