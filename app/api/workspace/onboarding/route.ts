import { NextResponse } from 'next/server'
import { queueAreas } from '@/lib/trends/eventCache'
import { utcDay } from '@/lib/trends/dates'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { beginSetup } from '@/lib/workspace/beginSetup'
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
    const isNew = (await store.findMembershipsByUser(actor.userId)).length === 0
    const snapshot = await completeOnboarding(store, actor, input, {
      seedSampleCatalog: parseSeedSampleCatalog(body),
    })
    if (isNew) {
      // The bakery is saved. These extras must not make someone submit it again.
      await beginSetup(store, actor, snapshot.bakery.id, body).catch(() => console.error('The setup guide could not be started.'))
    }
    // The profile is already saved. An unavailable optional queue must not cause a second submission.
    const queued = await queueAreas(snapshot.locations, utcDay(new Date(), 0)).then(() => true, () => false)
    return NextResponse.json({ snapshot, queued }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
