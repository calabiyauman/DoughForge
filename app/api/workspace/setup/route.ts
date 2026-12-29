import { readSettingsRequest } from '@/lib/business-settings/service'
import { WorkspaceForbiddenError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { workspaceErrorResponse } from '@/lib/workspace/http'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { readSetupChange } from '@/lib/workspace/setupGuide'
import { loadSetup, updateSetup } from '@/lib/workspace/setupStore'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' }

export async function GET() {
  try {
    return Response.json(await loadSetup(await getMongoWorkspaceStore(), await requireWorkspaceActor()), { headers })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    if (request.headers.get('origin') !== new URL(request.url).origin) throw new WorkspaceForbiddenError()
    const change = readSetupChange(await readSettingsRequest(request))
    if (!change) throw new WorkspaceValidationError(['Choose a setup step.'])
    return Response.json(await updateSetup(await getMongoWorkspaceStore(), actor, change), { headers })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
