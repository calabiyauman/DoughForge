import { localCalendar } from '@/lib/trends/eventCache'
import { localPlan } from '@/lib/trends/localPlan'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { WorkspaceConfigError, WorkspaceForbiddenError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { getPlannerProfile } from '@/lib/workspace/service'
import { requireWorkspaceActor } from '@/lib/workspace/session'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' }

export async function POST(request: Request) {
  try {
    if (!isWorkspaceConfigured()) throw new WorkspaceConfigError()
    if (request.headers.get('origin') !== new URL(request.url).origin) throw new WorkspaceForbiddenError()
    const actor = await requireWorkspaceActor()
    const body = await readJsonBody(request)
    if (request.headers.get('content-type') !== 'application/json' || !body || typeof body !== 'object' ||
        Array.isArray(body) || Object.keys(body).some(key => key !== 'locationId') ||
        ('locationId' in body && (typeof body.locationId !== 'string' || !body.locationId))) {
      throw new WorkspaceValidationError(['Select a saved bakery location.'])
    }
    const id = 'locationId' in body ? String(body.locationId) : undefined
    const { selected, locations, timezone } = await getPlannerProfile(await getMongoWorkspaceStore(), actor, id)
    const plan = await localPlan(selected, timezone, new Date(), localCalendar)
    return Response.json({
      ...plan, selected: selected.id,
      locations: locations.map(({ id, name, city, region }) => ({ id, name, city, region })),
    }, { headers })
  } catch (error) {
    const response = workspaceErrorResponse(error)
    for (const [key, value] of Object.entries(headers)) response.headers.set(key, value)
    return response
  }
}
