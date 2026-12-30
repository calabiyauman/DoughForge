import { NextResponse } from 'next/server'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'
import { parseIdeaInput } from '@/lib/workspace/marketing'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { deleteIdea, saveIdea } from '@/lib/workspace/service'
import { parseBakeryId, parseBodyBakeryId } from '@/lib/workspace/validation'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  try {
    const actor = await requireWorkspaceActor()
    const body = await readJsonBody(request)
    const idea = await saveIdea(await getMongoWorkspaceStore(), actor, parseIdeaInput(body), { bakeryId: parseBodyBakeryId(body), ideaId: params.id })
    return NextResponse.json({ idea })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}

export async function DELETE(request: Request, { params }: { params: { id: string } }) {
  try {
    const actor = await requireWorkspaceActor()
    const bakeryId = parseBakeryId(new URL(request.url).searchParams.get('bakeryId'))
    await deleteIdea(await getMongoWorkspaceStore(), actor, params.id, bakeryId)
    return NextResponse.json({ deleted: true })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
