import { randomUUID } from 'crypto'
import type { WorkspaceStore } from '@/lib/workspace/store'
import type { Bakery, Campaign, Location, Membership, OnboardingInput } from '@/lib/workspace/types'

export class MemoryWorkspaceStore implements WorkspaceStore {
  private bakeries = new Map<string, Bakery>()
  private memberships: Membership[] = []
  private locations: Location[] = []
  private campaigns = new Map<string, Campaign>()

  async findMembershipsByUser(userId: string): Promise<Membership[]> {
    return this.memberships.filter((membership) => membership.userId === userId)
  }

  async findMembership(userId: string, bakeryId: string): Promise<Membership | null> {
    return this.memberships.find((membership) => membership.userId === userId && membership.bakeryId === bakeryId) ?? null
  }

  async getBakery(bakeryId: string): Promise<Bakery | null> {
    return this.bakeries.get(bakeryId) ?? null
  }

  async listLocations(bakeryId: string): Promise<Location[]> {
    return this.locations.filter((location) => location.bakeryId === bakeryId)
  }

  async listCampaigns(bakeryId: string): Promise<Campaign[]> {
    return [...this.campaigns.values()]
      .filter((campaign) => campaign.bakeryId === bakeryId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  async getCampaign(campaignId: string): Promise<Campaign | null> {
    return this.campaigns.get(campaignId) ?? null
  }

  async createBakeryWithOwner(userId: string, input: OnboardingInput, now: string) {
    const bakery: Bakery = {
      id: randomUUID(),
      name: input.name,
      timezone: input.timezone,
      tone: input.tone,
      branding: input.branding,
      hours: input.hours,
      onboardingComplete: true,
      createdAt: now,
      updatedAt: now,
    }
    const membership: Membership = {
      id: randomUUID(),
      bakeryId: bakery.id,
      userId,
      role: 'owner',
      createdAt: now,
    }
    const locations = input.locations.map((location) => ({
      id: randomUUID(),
      bakeryId: bakery.id,
      name: location.name,
      city: location.city,
      region: location.region,
      createdAt: now,
      updatedAt: now,
    }))
    this.bakeries.set(bakery.id, bakery)
    this.memberships.push(membership)
    this.locations.push(...locations)
    return { bakery, membership, locations }
  }

  async updateBakery(bakeryId: string, input: OnboardingInput, now: string) {
    const current = this.bakeries.get(bakeryId)
    if (!current) {
      throw new Error('Bakery missing from memory store.')
    }
    const bakery: Bakery = {
      ...current,
      name: input.name,
      timezone: input.timezone,
      tone: input.tone,
      branding: input.branding,
      hours: input.hours,
      onboardingComplete: true,
      updatedAt: now,
    }
    this.bakeries.set(bakeryId, bakery)
    this.locations = this.locations.filter((location) => location.bakeryId !== bakeryId)
    const locations = input.locations.map((location) => ({
      id: randomUUID(),
      bakeryId,
      name: location.name,
      city: location.city,
      region: location.region,
      createdAt: now,
      updatedAt: now,
    }))
    this.locations.push(...locations)
    return { bakery, locations }
  }

  async createCampaign(bakeryId: string, userId: string, title: string, detail: string, now: string) {
    const campaign: Campaign = {
      id: randomUUID(),
      bakeryId,
      title,
      detail,
      status: 'draft',
      createdBy: userId,
      createdAt: now,
      updatedAt: now,
    }
    this.campaigns.set(campaign.id, campaign)
    return campaign
  }

  async updateCampaign(campaignId: string, title: string, detail: string, now: string) {
    const current = this.campaigns.get(campaignId)
    if (!current) {
      throw new Error('Campaign missing from memory store.')
    }
    const campaign = { ...current, title, detail, updatedAt: now }
    this.campaigns.set(campaignId, campaign)
    return campaign
  }

  async ensureIndexes(): Promise<void> {
    return
  }

  seedMembership(membership: Membership) {
    this.memberships.push(membership)
  }
}
