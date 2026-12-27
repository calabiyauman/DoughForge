import { addCalendarDays } from '@/lib/trends/dates'
import { MemoryWorkspaceStore } from '@/lib/workspace/memoryStore'
import {
  calendarDateInTimeZone, generateCampaignDraft, recordIngredientPurchase, recordIngredientWaste, saveRecipe, updateShopRequestStatus,
} from '@/lib/workspace/service'
import type { RequestStatus, WorkspaceActor } from '@/lib/workspace/types'
import { defaultHours } from '@/lib/workspace/validation'

// Everything here is made up. Addresses use example.com and phone numbers use the
// 555-01xx range, which are both reserved for examples.
export const DEMO_ACTOR: WorkspaceActor = { userId: 'demo-visitor', name: 'Demo visitor', email: 'owner@example.com' }
export const DEMO_REPLY_TO = 'hello@example.com'
export const DEMO_SENDER = 'Sample Street Bakery <orders@example.com>'
const TIMEZONE = 'America/Chicago'

const PRODUCTS = [
  { name: 'Sourdough loaf', priceCents: 900, costCents: 260, dailyCapacity: 40, leadTimeHours: 24, category: 'Bread', sold: 14 },
  { name: 'Butter croissant', priceCents: 425, costCents: 135, dailyCapacity: 90, leadTimeHours: 12, category: 'Pastries', sold: 31 },
  { name: 'Cinnamon roll', priceCents: 475, costCents: 120, dailyCapacity: 60, leadTimeHours: 12, category: 'Pastries', sold: 22 },
  { name: 'Chocolate chip cookie', priceCents: 300, costCents: 80, dailyCapacity: 120, leadTimeHours: 12, category: 'Cookies', sold: 38 },
  { name: 'Celebration cake', priceCents: 5200, costCents: 1650, dailyCapacity: 4, leadTimeHours: 48, category: 'Cakes', sold: 1 },
] as const
type ProductName = (typeof PRODUCTS)[number]['name']

const INGREDIENTS = [
  { name: 'Bread flour', unit: 'kg', onHandQuantity: 42, costPerUnitCents: 140 },
  { name: 'Butter', unit: 'kg', onHandQuantity: 9, costPerUnitCents: 880 },
  { name: 'Sugar', unit: 'kg', onHandQuantity: 16, costPerUnitCents: 125 },
  { name: 'Eggs', unit: 'each', onHandQuantity: 180, costPerUnitCents: 28 },
  { name: 'Chocolate chips', unit: 'kg', onHandQuantity: 5, costPerUnitCents: 960 },
] as const
type IngredientName = (typeof INGREDIENTS)[number]['name']

const RECIPES: { product: ProductName; yields: number; notes: string; lines: [IngredientName, number][] }[] = [
  { product: 'Sourdough loaf', yields: 20, notes: 'Mix the evening before.', lines: [['Bread flour', 10]] },
  { product: 'Cinnamon roll', yields: 24, notes: '', lines: [['Bread flour', 3], ['Butter', 1], ['Sugar', 1], ['Eggs', 6]] },
  { product: 'Celebration cake', yields: 1, notes: 'Two layers. Chill before finishing.', lines: [['Bread flour', 1], ['Butter', 1], ['Sugar', 1], ['Eggs', 8]] },
]

// Days from today. The reference customers see is the first eight characters of the ID.
const ORDERS: {
  id: string; customer: string; days: number; delivery?: boolean; status: RequestStatus; notes?: string; items: [ProductName, number][]
}[] = [
  { id: 'demo1001', customer: 'Alex Sample', days: 2, status: 'requested', notes: 'Please write “Happy birthday” on the cake.', items: [['Celebration cake', 1], ['Chocolate chip cookie', 12]] },
  { id: 'demo1002', customer: 'Jamie Sample', days: 3, delivery: true, status: 'requested', items: [['Cinnamon roll', 24]] },
  { id: 'demo1003', customer: 'Riley Sample', days: 1, status: 'confirmed', items: [['Sourdough loaf', 4], ['Butter croissant', 12]] },
  { id: 'demo1004', customer: 'Morgan Sample', days: 1, status: 'confirmed', items: [['Celebration cake', 1]] },
  { id: 'demo0901', customer: 'Riley Sample', days: -6, status: 'completed', items: [['Sourdough loaf', 3]] },
  { id: 'demo0902', customer: 'Casey Sample', days: -4, status: 'completed', items: [['Butter croissant', 18]] },
  { id: 'demo0903', customer: 'Drew Sample', days: -3, status: 'declined', items: [['Celebration cake', 2]] },
]

function stepsTo(status: RequestStatus): RequestStatus[] {
  switch (status) {
    case 'waitlisted':
    case 'requested': return []
    case 'confirmed': return ['confirmed']
    case 'ready': return ['confirmed', 'ready']
    case 'completed': return ['confirmed', 'ready', 'completed']
    case 'declined': return ['declined']
    default: {
      const exhaustive: never = status
      return exhaustive
    }
  }
}

function row<T extends { name: string }>(rows: T[], name: string): T {
  const found = rows.find((entry) => entry.name === name)
  if (!found) throw new Error(`The sample data has no ${name}.`)
  return found
}

// Yesterday's sales as a register might export them. The customer column shows that
// personal columns are recognized and left out.
function sampleCsv(yesterday: string): string {
  return [
    'Item name,Quantity,Net sales,Date,Order ID,Customer name',
    `Sourdough loaf,3,27.00,${yesterday},S-1,Alex Sample`,
    `Butter croissant,12,51.00,${yesterday},S-2,Jamie Sample`,
    `Cinnamon roll,6,28.50,${yesterday},S-3,Riley Sample`,
    `Chocolate chip cookie,24,72.00,${yesterday},S-4,Morgan Sample`,
    `Butter croissant,-2,-8.50,${yesterday},S-5,Jamie Sample`,
  ].join('\n')
}

export async function createSampleBakery(now = new Date()) {
  const store = new MemoryWorkspaceStore()
  const today = calendarDateInTimeZone(now, TIMEZONE)
  const day = (days: number) => addCalendarDays(today, days)
  const created = now.toISOString()

  const { bakery, membership, locations } = await store.createBakeryWithOwner(DEMO_ACTOR.userId, {
    name: 'Sample Street Bakery', timezone: TIMEZONE, tone: 'Warm', branding: { primaryColor: '#344ddb' }, hours: defaultHours(),
    locations: [{ name: 'Main Street', city: 'Exampleville', region: 'MN' }, { name: 'Market Hall', city: 'Exampleville', region: 'MN' }],
    goals: { weeklyOrders: 40, weeklyRevenueCents: 400_000 }, voiceSample: '', defaultLeadTimeHours: 24,
  }, created)

  for (const { sold: _sold, ...product } of PRODUCTS) {
    await store.createCatalogItem(bakery.id, { ...product, photoUrl: '', photoId: '', fulfillment: 'both', listedOnShop: true }, created)
  }
  const catalog = await store.listCatalog(bakery.id)

  for (const ingredient of INGREDIENTS) await store.createIngredient(bakery.id, ingredient, created)
  const ingredients = await store.listIngredients(bakery.id)
  for (const { product, yields, notes, lines } of RECIPES) {
    await saveRecipe(store, DEMO_ACTOR, {
      catalogItemId: row(catalog, product).id, yieldQuantity: yields, notes,
      ingredients: lines.map(([name, quantity]) => ({ ingredientId: row(ingredients, name).id, quantity })),
    })
  }
  await recordIngredientPurchase(store, DEMO_ACTOR, {
    ingredientId: row(ingredients, 'Bread flour').id, kind: 'purchase', quantity: 20, costCents: 2800, occurredOn: day(-3), note: 'Weekly delivery',
  })
  await recordIngredientWaste(store, DEMO_ACTOR, {
    ingredientId: row(ingredients, 'Eggs').id, kind: 'waste', quantity: 6, costCents: null, occurredOn: day(-1), note: 'Cracked in the walk-in',
  })

  for (const { id, customer, days, delivery, status, notes = '', items } of ORDERS) {
    const lines = items.map(([name, quantity]) => {
      const product = row(catalog, name)
      return { catalogItemId: product.id, name, quantity, unitPriceCents: product.priceCents }
    })
    await store.createRequest({
      id, bakeryId: bakery.id, customerName: customer, email: `${customer.split(' ')[0].toLowerCase()}@example.com`, phone: '555-0142',
      fulfillment: delivery ? 'local_delivery' : 'pickup', preferredDate: day(days), locationId: locations[0].id, locationName: locations[0].name,
      notes, items: lines, estimatedSubtotalCents: lines.reduce((sum, line) => sum + line.quantity * line.unitPriceCents, 0),
      estimatedDeliveryFeeCents: 0, status: 'requested', createdAt: created, updatedAt: created,
    })
    for (const step of stepsTo(status)) await updateShopRequestStatus(store, DEMO_ACTOR, id, step)
  }

  // Two weeks of daily totals, ending the day before the sample file starts.
  await store.importSales(bakery.id, Array.from({ length: 14 }, (_, index) => index + 2).flatMap((ago) =>
    PRODUCTS.map(({ name, priceCents, sold }, position) => {
      const quantity = Math.max(1, sold + (ago * 7 + position * 3) % 9 - 4)
      return { itemName: name, quantity, revenueCents: quantity * priceCents, soldOn: day(-ago) }
    })), created)

  await generateCampaignDraft(store, DEMO_ACTOR, {
    catalogItemId: row(catalog, 'Cinnamon roll').id, ownerNote: 'Baked every Saturday morning.',
  })

  return { store, membership, today, sampleCsv: sampleCsv(day(-1)) }
}

export type SampleBakery = Awaited<ReturnType<typeof createSampleBakery>>
