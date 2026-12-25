import assert from 'node:assert/strict'
import test from 'node:test'
import { MemoryWorkspaceStore } from '../lib/workspace/memoryStore'
import { KAY_AND_ROSE_PILOT_FIXTURE } from '../lib/workspace/pilotFixture'
import {
  completeOnboarding,
  getCampaignForActor,
  getWorkspaceSnapshot,
  saveCampaignDraft,
} from '../lib/workspace/service'
import {
  WorkspaceAuthError,
  WorkspaceForbiddenError,
  WorkspaceNotFoundError,
  WorkspaceValidationError,
} from '../lib/workspace/errors'
import { parseCampaignDraftInput, parseOnboardingInput } from '../lib/workspace/validation'
import type { WorkspaceActor } from '../lib/workspace/types'

const owner: WorkspaceActor = { userId: 'user-owner', email: 'owner@example.test', name: 'Owner' }
const otherOwner: WorkspaceActor = { userId: 'user-other', email: 'other@example.test', name: 'Other' }
const employee: WorkspaceActor = { userId: 'user-employee', email: 'employee@example.test', name: 'Employee' }

test('logged-out workspace access is denied', async () => {
  const store = new MemoryWorkspaceStore()
  await assert.rejects(() => getWorkspaceSnapshot(store, null), WorkspaceAuthError)
  await assert.rejects(() => saveCampaignDraft(store, null, { title: 'Draft', detail: '' }), WorkspaceAuthError)
})

test('first owner onboarding persists bakery profile and campaign draft', async () => {
  const store = new MemoryWorkspaceStore()
  const snapshot = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  assert.equal(snapshot.bakery.name, 'Kay & Rose')
  assert.equal(snapshot.bakery.timezone, 'America/New_York')
  assert.deepEqual(snapshot.locations.map((location) => location.city), ['Johnsonburg', 'Kane'])
  assert.equal(snapshot.membership.role, 'owner')

  const draft = await saveCampaignDraft(store, owner, {
    title: 'Saturday cinnamon rolls',
    detail: 'Pickup in Johnsonburg after 9.',
  })

  const reloaded = await getWorkspaceSnapshot(store, owner)
  assert.equal(reloaded?.campaigns[0]?.id, draft.id)
  assert.equal(reloaded?.campaigns[0]?.title, 'Saturday cinnamon rolls')
})

test('forged bakery and campaign IDs cannot cross tenant boundaries', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  const second = await completeOnboarding(store, otherOwner, {
    ...KAY_AND_ROSE_PILOT_FIXTURE,
    name: 'Other Bakery',
  })
  const foreignDraft = await saveCampaignDraft(store, otherOwner, { title: 'Secret special', detail: 'Do not leak' })

  await assert.rejects(() => getWorkspaceSnapshot(store, owner, second.bakery.id), WorkspaceForbiddenError)
  await assert.rejects(() => getCampaignForActor(store, owner, foreignDraft.id), WorkspaceNotFoundError)
  await assert.rejects(
    () => saveCampaignDraft(store, owner, { title: 'Hijack', detail: '' }, { campaignId: foreignDraft.id }),
    WorkspaceNotFoundError
  )
  await assert.rejects(
    () => saveCampaignDraft(store, owner, { title: 'Hijack', detail: '' }, { bakeryId: second.bakery.id }),
    WorkspaceForbiddenError
  )
  assert.equal(first.bakery.id === second.bakery.id, false)
})

test('employees can save drafts but cannot update bakery onboarding', async () => {
  const store = new MemoryWorkspaceStore()
  const snapshot = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  store.seedMembership({
    id: 'membership-employee',
    bakeryId: snapshot.bakery.id,
    userId: employee.userId,
    role: 'employee',
    createdAt: new Date().toISOString(),
  })

  const draft = await saveCampaignDraft(store, employee, { title: 'Staff draft', detail: 'Needs review' }, { bakeryId: snapshot.bakery.id })
  assert.equal(draft.bakeryId, snapshot.bakery.id)

  await assert.rejects(
    () => completeOnboarding(store, employee, { ...KAY_AND_ROSE_PILOT_FIXTURE, name: 'Changed' }),
    WorkspaceForbiddenError
  )
})

test('onboarding and campaign validation reject incomplete payloads', () => {
  assert.throws(() => parseOnboardingInput({ name: 'Kay & Rose' }), WorkspaceValidationError)
  assert.throws(() => parseCampaignDraftInput({ title: '' }), WorkspaceValidationError)
})
