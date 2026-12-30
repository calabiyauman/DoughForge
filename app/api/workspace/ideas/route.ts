import { NextResponse } from 'next/server'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'
import { parseIdeaInput } from '@/lib/workspace/marketing'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { saveIdea } from '@/lib/workspace/service'
import { parseBodyBakeryId } from '@/lib/workspace/validation'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const body = await readJsonBody(request)
    const idea = await saveIdea(await getMongoWorkspaceStore(), actor, parseIdeaInput(body), { bakeryId: parseBodyBakeryId(body) })
    return NextResponse.json({ idea }, { status: 201 })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
