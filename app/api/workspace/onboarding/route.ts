import { NextResponse } from 'next/server'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { completeOnboarding } from '@/lib/workspace/service'
import { parseOnboardingInput } from '@/lib/workspace/validation'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const input = parseOnboardingInput(await readJsonBody(request))
    const store = await getMongoWorkspaceStore()
    const snapshot = await completeOnboarding(store, actor, input)
    return NextResponse.json({ snapshot })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
