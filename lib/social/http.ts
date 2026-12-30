import { NextResponse } from 'next/server'
import { connectionErrorResponse } from '@/lib/connections/http'
import { bakeryConnections } from '@/lib/connections/server'
import { WorkspaceForbiddenError } from '@/lib/workspace/errors'
import { readJsonBody } from '@/lib/workspace/http'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import type { WorkspaceActor } from '@/lib/workspace/types'
import { parseBakeryId } from '@/lib/workspace/validation'
import { openSocial, type Social } from './posts'

export async function socialAction(request: Request, signIn: () => Promise<WorkspaceActor>, work: (social: Social, input: Record<string, unknown>) => Promise<unknown>) {
  try {
    const actor = await signIn()
    if (request.headers.get('content-type')?.split(';')[0] !== 'application/json' || request.headers.get('sec-fetch-site') === 'cross-site') {
      throw new WorkspaceForbiddenError('Use DoughForge to do this.')
    }
    const body = await readJsonBody(request, 40_000)
    const input = body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : {}
    const social = await openSocial(await getMongoWorkspaceStore(), await bakeryConnections(), actor, parseBakeryId(input.bakeryId))
    return NextResponse.json(await work(social, input), { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    return connectionErrorResponse(error)
  }
}
