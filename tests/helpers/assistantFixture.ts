import assert from 'node:assert/strict'
import { FakeMongo } from './FakeMongo'
import { runTool, type Proposal, type ToolContext } from '@/lib/assistant/tools'
import { MemoryWorkspaceStore } from '@/lib/workspace/memoryStore'
import { MongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import type { WorkspaceStore } from '@/lib/workspace/store'
import type { CatalogItemInput, Membership, MembershipRole, ShopRequest } from '@/lib/workspace/types'
import { defaultHours, parseCatalogItemInput } from '@/lib/workspace/validation'

export const now = '2026-05-01T00:00:00.000Z'
export const day = '2026-05-02'

export const stores: Array<[string, () => Promise<WorkspaceStore>]> = [
  ['memory', async () => new MemoryWorkspaceStore()],
  ['Mongo (fake)', async () => {
    const store = new MongoWorkspaceStore(new FakeMongo().db)
    await store.ensureIndexes()
    return store
  }],
]

export async function bakeryFor(store: WorkspaceStore, userId = 'owner') {
  const actor = { userId, name: 'PRIVATE Owner', email: `${userId}@example.test` }
  const { bakery, membership, locations } = await store.createBakeryWithOwner(userId, {
    name: 'Little Loaves', timezone: 'America/New_York', tone: 'Warm', branding: { primaryColor: '#aaaaaa' }, hours: defaultHours(),
    goals: { weeklyOrders: 15, weeklyRevenueCents: 30000 }, voiceSample: '', defaultLeadTimeHours: 24,
    locations: [{ name: 'Main', city: 'Boston', region: 'MA' }, { name: 'Harbor', city: 'Boston', region: 'MA' }],
  }, now)
  const ctx: ToolContext = { store, actor, membership: { ...membership } }
  return { store, ctx, actor, bakery, membership, locations }
}

export async function setRole(store: WorkspaceStore, membership: Membership, role: MembershipRole) {
  membership.role = role // The memory store keeps this very object.
  if (store instanceof MongoWorkspaceStore) await store['db'].collection('memberships').updateOne({ id: membership.id }, { $set: { role } })
}

export function product(changes: Partial<CatalogItemInput> = {}): CatalogItemInput {
  return { ...parseCatalogItemInput({ name: 'Bun', priceCents: 300, costCents: 100, dailyCapacity: 10, leadTimeHours: 12, listedOnShop: false, fulfillment: 'both' }), ...changes }
}

export function order(bakeryId: string, catalogItemId: string, changes: Partial<ShopRequest>): ShopRequest {
  return {
    id: 'aaaa1111-0000', bakeryId, customerName: 'Robin Baker', email: 'buyer@example.test', phone: '617-555-1234',
    fulfillment: 'pickup', preferredDate: day, locationId: '', locationName: '', notes: 'PRIVATE nut allergy',
    items: [{ catalogItemId, name: 'Bun', quantity: 6, unitPriceCents: 300 }],
    estimatedSubtotalCents: 1800, estimatedDeliveryFeeCents: 0, status: 'requested', createdAt: now, updatedAt: now, ...changes,
  }
}

export async function propose(ctx: ToolContext, name: string, args: unknown): Promise<Proposal> {
  const { data, proposal } = await runTool(ctx, name, args)
  assert.ok(proposal)
  assert.doesNotMatch(JSON.stringify([data, proposal]), /PRIVATE|example\.test|617-555/)
  return proposal
}

export async function readTool<T>(ctx: ToolContext, name: string, args: unknown): Promise<T> {
  const { data, proposal } = await runTool(ctx, name, args)
  assert.equal(proposal, undefined)
  const output = JSON.stringify(data)
  assert.doesNotMatch(output, /PRIVATE|example\.test|617-555/)
  assert.ok(output.length < 12_000, `${name} returned ${output.length} characters`)
  return data as T
}
