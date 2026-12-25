import { randomUUID } from 'crypto'
import type { Db, Document } from 'mongodb'
import { getMongoDb } from '@/lib/workspace/mongo'
import type { WorkspaceStore } from '@/lib/workspace/store'
import type { Bakery, Campaign, Location, Membership, OnboardingInput } from '@/lib/workspace/types'

type BakeryDoc = Bakery & { _id: string }
type MembershipDoc = Membership & { _id: string }
type LocationDoc = Location & { _id: string }
type CampaignDoc = Campaign & { _id: string }

function fromBakery(doc: BakeryDoc): Bakery {
  const { _id, ...bakery } = doc
  return { ...bakery, id: bakery.id || _id }
}

function fromMembership(doc: MembershipDoc): Membership {
  const { _id, ...membership } = doc
  return { ...membership, id: membership.id || _id }
}

function fromLocation(doc: LocationDoc): Location {
  const { _id, ...location } = doc
  return { ...location, id: location.id || _id }
}

function fromCampaign(doc: CampaignDoc): Campaign {
  const { _id, ...campaign } = doc
  return { ...campaign, id: campaign.id || _id }
}

type StringIdDoc = Document & { _id: string }

export class MongoWorkspaceStore implements WorkspaceStore {
  constructor(private readonly db: Db) {}

  private collection(name: string) {
    return this.db.collection<StringIdDoc>(name)
  }

  async ensureIndexes(): Promise<void> {
    await Promise.all([
      this.collection('memberships').createIndex({ bakeryId: 1, userId: 1 }, { unique: true }),
      this.collection('memberships').createIndex({ userId: 1 }),
      this.collection('locations').createIndex({ bakeryId: 1 }),
      this.collection('campaigns').createIndex({ bakeryId: 1, updatedAt: -1 }),
      this.collection('bakeries').createIndex({ updatedAt: -1 }),
    ])
  }

  async findMembershipsByUser(userId: string): Promise<Membership[]> {
    const docs = await this.collection('memberships').find({ userId }).toArray() as MembershipDoc[]
    return docs.map(fromMembership)
  }

  async findMembership(userId: string, bakeryId: string): Promise<Membership | null> {
    const doc = await this.collection('memberships').findOne({ userId, bakeryId }) as MembershipDoc | null
    return doc ? fromMembership(doc) : null
  }

  async getBakery(bakeryId: string): Promise<Bakery | null> {
    const doc = await this.collection('bakeries').findOne({ id: bakeryId }) as BakeryDoc | null
    return doc ? fromBakery(doc) : null
  }

  async listLocations(bakeryId: string): Promise<Location[]> {
    const docs = await this.collection('locations').find({ bakeryId }).toArray() as LocationDoc[]
    return docs.map(fromLocation)
  }

  async listCampaigns(bakeryId: string): Promise<Campaign[]> {
    const docs = await this.collection('campaigns').find({ bakeryId }).sort({ updatedAt: -1 }).toArray() as CampaignDoc[]
    return docs.map(fromCampaign)
  }

  async getCampaign(campaignId: string): Promise<Campaign | null> {
    const doc = await this.collection('campaigns').findOne({ id: campaignId }) as CampaignDoc | null
    return doc ? fromCampaign(doc) : null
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
    const locations: Location[] = input.locations.map((location) => ({
      id: randomUUID(),
      bakeryId: bakery.id,
      name: location.name,
      city: location.city,
      region: location.region,
      createdAt: now,
      updatedAt: now,
    }))

    await this.collection('bakeries').insertOne({ _id: bakery.id, ...bakery })
    await this.collection('memberships').insertOne({ _id: membership.id, ...membership })
    if (locations.length > 0) {
      await this.collection('locations').insertMany(locations.map((location) => ({ _id: location.id, ...location })))
    }
    return { bakery, membership, locations }
  }

  async updateBakery(bakeryId: string, input: OnboardingInput, now: string) {
    const bakery = await this.getBakery(bakeryId)
    if (!bakery) {
      throw new Error('Bakery missing from Mongo store.')
    }
    const updated: Bakery = {
      ...bakery,
      name: input.name,
      timezone: input.timezone,
      tone: input.tone,
      branding: input.branding,
      hours: input.hours,
      onboardingComplete: true,
      updatedAt: now,
    }
    await this.collection('bakeries').updateOne({ id: bakeryId }, { $set: updated })
    await this.collection('locations').deleteMany({ bakeryId })
    const locations: Location[] = input.locations.map((location) => ({
      id: randomUUID(),
      bakeryId,
      name: location.name,
      city: location.city,
      region: location.region,
      createdAt: now,
      updatedAt: now,
    }))
    if (locations.length > 0) {
      await this.collection('locations').insertMany(locations.map((location) => ({ _id: location.id, ...location })))
    }
    return { bakery: updated, locations }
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
    await this.collection('campaigns').insertOne({ _id: campaign.id, ...campaign })
    return campaign
  }

  async updateCampaign(campaignId: string, title: string, detail: string, now: string) {
    const campaign = await this.getCampaign(campaignId)
    if (!campaign) {
      throw new Error('Campaign missing from Mongo store.')
    }
    const updated = { ...campaign, title, detail, updatedAt: now }
    await this.collection('campaigns').updateOne({ id: campaignId }, { $set: updated })
    return updated
  }
}

let indexesReady: Promise<void> | null = null

export async function getMongoWorkspaceStore(): Promise<MongoWorkspaceStore> {
  const store = new MongoWorkspaceStore(await getMongoDb())
  if (!indexesReady) {
    indexesReady = store.ensureIndexes()
  }
  await indexesReady
  return store
}
