import {
  WorkspaceAuthError,
  WorkspaceForbiddenError,
  WorkspaceNotFoundError,
} from '@/lib/workspace/errors'
import { assertMembershipAction } from '@/lib/workspace/authorization'
import type { WorkspaceStore } from '@/lib/workspace/store'
import type {
  Campaign,
  CampaignDraftInput,
  Membership,
  OnboardingInput,
  WorkspaceActor,
  WorkspaceSnapshot,
} from '@/lib/workspace/types'

function nowIso(): string {
  return new Date().toISOString()
}

function requireActor(actor: WorkspaceActor | null): WorkspaceActor {
  if (!actor?.userId) {
    throw new WorkspaceAuthError()
  }
  return actor
}

async function resolveMembership(
  store: WorkspaceStore,
  userId: string,
  bakeryId?: string
): Promise<Membership | null> {
  if (bakeryId) {
    return store.findMembership(userId, bakeryId)
  }
  const memberships = await store.findMembershipsByUser(userId)
  return memberships[0] ?? null
}

export async function getWorkspaceSnapshot(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  bakeryId?: string
): Promise<WorkspaceSnapshot | null> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    if (bakeryId) {
      throw new WorkspaceForbiddenError()
    }
    return null
  }

  assertMembershipAction(membership, membership.bakeryId, 'read-bakery')
  const bakery = await store.getBakery(membership.bakeryId)
  if (!bakery) {
    throw new WorkspaceNotFoundError('Bakery profile was not found.')
  }

  return {
    bakery,
    membership,
    locations: await store.listLocations(bakery.id),
    campaigns: await store.listCampaigns(bakery.id),
  }
}

export async function completeOnboarding(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: OnboardingInput
): Promise<WorkspaceSnapshot> {
  const user = requireActor(actor)
  const existing = await store.findMembershipsByUser(user.userId)
  const now = nowIso()

  if (existing.length === 0) {
    const created = await store.createBakeryWithOwner(user.userId, input, now)
    return {
      bakery: created.bakery,
      membership: created.membership,
      locations: created.locations,
      campaigns: [],
    }
  }

  const membership = existing[0]
  assertMembershipAction(membership, membership.bakeryId, 'update-bakery')
  const updated = await store.updateBakery(membership.bakeryId, input, now)
  return {
    bakery: updated.bakery,
    membership,
    locations: updated.locations,
    campaigns: await store.listCampaigns(membership.bakeryId),
  }
}

export async function saveCampaignDraft(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: CampaignDraftInput,
  options: { bakeryId?: string; campaignId?: string } = {}
): Promise<Campaign> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, options.bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'write-campaigns')

  const now = nowIso()
  if (!options.campaignId) {
    return store.createCampaign(membership.bakeryId, user.userId, input.title, input.detail, now)
  }

  const campaign = await store.getCampaign(options.campaignId)
  if (!campaign || campaign.bakeryId !== membership.bakeryId) {
    throw new WorkspaceNotFoundError('Campaign draft was not found.')
  }
  return store.updateCampaign(campaign.id, input.title, input.detail, now)
}

export async function getCampaignForActor(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  campaignId: string,
  bakeryId?: string
): Promise<Campaign> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'read-campaigns')
  const campaign = await store.getCampaign(campaignId)
  if (!campaign || campaign.bakeryId !== membership.bakeryId) {
    throw new WorkspaceNotFoundError('Campaign draft was not found.')
  }
  return campaign
}
