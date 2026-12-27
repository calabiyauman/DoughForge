import { bakerySpecialties, specialtyStore } from '@/lib/bakery-specialties/service'
import { readSettingsRequest } from '@/lib/business-settings/service'
import { WorkspaceError, WorkspaceForbiddenError } from '@/lib/workspace/errors'
import { getMongoDb } from '@/lib/workspace/mongo'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { requireWorkspaceActor } from '@/lib/workspace/session'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' }

async function handle(request?: Request) {
  try {
    const actor = await requireWorkspaceActor()
    if (request && request.headers.get('origin') !== new URL(request.url).origin) {
      throw new WorkspaceForbiddenError()
    }
    const update = request ? { body: await readSettingsRequest(request) } : undefined
    const saved = await bakerySpecialties(await getMongoWorkspaceStore(), specialtyStore(await getMongoDb()), actor, update)
    return Response.json(saved, { headers })
  } catch (error) {
    const failure = error instanceof WorkspaceError ? error : new WorkspaceError(500, 'unavailable', 'Specialties unavailable.')
    return Response.json({ error: failure.message }, { status: failure.status, headers })
  }
}

export function GET() {
  return handle()
}

export function PUT(request: Request) {
  return handle(request)
}
