import { NextResponse } from 'next/server'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { getWorkspaceSnapshot, saveRecipe } from '@/lib/workspace/service'
import { parseBakeryId, parseRecipeInput } from '@/lib/workspace/validation'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const bakeryId = parseBakeryId(new URL(request.url).searchParams.get('bakeryId'))
    const store = await getMongoWorkspaceStore()
    const snapshot = await getWorkspaceSnapshot(store, actor, bakeryId)
    return NextResponse.json({ recipes: snapshot?.recipes ?? [] })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const body = await readJsonBody(request)
    const input = parseRecipeInput(body)
    const bakeryId = parseBakeryId(
      body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>).bakeryId : undefined
    )
    const store = await getMongoWorkspaceStore()
    const recipe = await saveRecipe(store, actor, input, bakeryId)
    return NextResponse.json({ recipe }, { status: 201 })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
