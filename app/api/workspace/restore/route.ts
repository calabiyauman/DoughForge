import { NextResponse } from 'next/server'
import { bakeryConnections } from '@/lib/connections/server'
import { closeBakeryConnections } from '@/lib/connections/service'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { previewBakeryRestore, restoreBakeryFromBackup } from '@/lib/workspace/service'
import { parseBakeryId } from '@/lib/workspace/validation'
import { parseBakeryRestoreInput } from '@/lib/workspace/restore'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const body = await readJsonBody(request)
    const input = parseBakeryRestoreInput(body)
    const bakeryId = parseBakeryId(
      body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>).bakeryId : undefined
    )
    const store = await getMongoWorkspaceStore()
    if (input.dryRun) {
      return NextResponse.json(await previewBakeryRestore(store, actor, input, bakeryId))
    }
    return NextResponse.json(await restoreBakeryFromBackup(store, actor, input, bakeryId,
      async (id, userId) => closeBakeryConnections(await bakeryConnections(), id, userId)))
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
