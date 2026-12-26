import { NextResponse } from 'next/server'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { completeOnboarding } from '@/lib/workspace/service'
import { parseOnboardingInput, parseSeedSampleCatalog } from '@/lib/workspace/validation'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  try {
    const actor = await requireWorkspaceActor()
    const body = await readJsonBody(request)
    const input = parseOnboardingInput(body)
    const store = await getMongoWorkspaceStore()
    const snapshot = await completeOnboarding(store, actor, input, {
      seedSampleCatalog: parseSeedSampleCatalog(body),
    })
    return NextResponse.json({ snapshot })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
