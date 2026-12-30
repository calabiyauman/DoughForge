import { NextResponse } from 'next/server'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { addIngredient, getWorkspaceSnapshot } from '@/lib/workspace/service'
import { parseBakeryId, parseIngredientInput } from '@/lib/workspace/validation'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const bakeryId = parseBakeryId(new URL(request.url).searchParams.get('bakeryId'))
    const store = await getMongoWorkspaceStore()
    const snapshot = await getWorkspaceSnapshot(store, actor, bakeryId)
    return NextResponse.json({ ingredients: snapshot?.ingredients ?? [] })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const body = await readJsonBody(request)
    const input = parseIngredientInput(body)
    const bakeryId = parseBakeryId(
      body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>).bakeryId : undefined
    )
    const store = await getMongoWorkspaceStore()
    const ingredient = await addIngredient(store, actor, input, bakeryId)
    return NextResponse.json({ ingredient }, { status: 201 })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
