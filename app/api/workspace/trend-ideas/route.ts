import { bakerySpecialties, specialtyStore } from '@/lib/bakery-specialties/service'
import { cachedTrends } from '@/lib/trends/cached'
import { ideaCards } from '@/lib/trends/publicIdeas'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { WorkspaceConfigError } from '@/lib/workspace/errors'
import { workspaceErrorResponse } from '@/lib/workspace/http'
import { getMongoDb } from '@/lib/workspace/mongo'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { requireWorkspaceActor } from '@/lib/workspace/session'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 30

const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' }

export async function GET() {
  try {
    if (!isWorkspaceConfigured()) throw new WorkspaceConfigError()
    const actor = await requireWorkspaceActor()
    const { preferences } = await bakerySpecialties(await getMongoWorkspaceStore(), specialtyStore(await getMongoDb()), actor)
    return Response.json(ideaCards(await cachedTrends(10_000), preferences, new Date()), { headers })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
