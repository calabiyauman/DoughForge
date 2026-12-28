import { addCalendarDays } from '@/lib/trends/dates'
import { MemoryWorkspaceStore } from '@/lib/workspace/memoryStore'
import { planOf, writePosts } from '@/lib/workspace/marketing'
import {
  approveCampaignDraft, calendarDateInTimeZone, generateCampaignDraft, recordIngredientPurchase, recordIngredientWaste, saveCampaignDraft, saveIdea, saveRecipe,
  updateShopRequestStatus,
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
  { name: 'Sourdough loaf', priceCents: 900, costCents: 260, dailyCapacity: 48, leadTimeHours: 24, category: 'Bread', sold: 28 },
  { name: 'Butter croissant', priceCents: 425, costCents: 135, dailyCapacity: 120, leadTimeHours: 12, category: 'Pastries', sold: 64 },
  { name: 'Cinnamon roll', priceCents: 475, costCents: 120, dailyCapacity: 80, leadTimeHours: 12, category: 'Pastries', sold: 46 },
  { name: 'Chocolate chip cookie', priceCents: 300, costCents: 80, dailyCapacity: 160, leadTimeHours: 12, category: 'Cookies', sold: 78 },
  { name: 'Celebration cake', priceCents: 5200, costCents: 1650, dailyCapacity: 6, leadTimeHours: 48, category: 'Cakes', sold: 2 },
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

// Drawn for the demo, in public/demo.
const PHOTOS: { file: string; caption: string; product: ProductName }[] = [
  { file: 'loaf', caption: 'Sourdough on the board', product: 'Sourdough loaf' },
  { file: 'croissants', caption: 'Croissants, fresh out', product: 'Butter croissant' },
  { file: 'cinnamon-rolls', caption: 'Iced cinnamon rolls', product: 'Cinnamon roll' },
  { file: 'cookies', caption: 'Cookies by the dozen', product: 'Chocolate chip cookie' },
  { file: 'cake', caption: 'Birthday cake with candles', product: 'Celebration cake' },
]

const POSTS: { title: string; detail: string; days: number; time: string; photo: number; price: string; approved?: boolean }[] = [
  { title: 'Fresh croissants this morning', detail: 'Butter croissants are out of the oven. Come early, they go fast.', days: 0, time: '08:00', photo: 1, price: '$4.25 each', approved: true },
  { title: 'Cookie dozens for the weekend', detail: 'A dozen chocolate chip cookies, boxed and ready to share.', days: 3, time: '09:30', photo: 3, price: '$30 a dozen' },
  // No price yet, so there's a reminder to show.
  { title: 'Celebration cakes made to order', detail: 'Two layers, any message. Give us two days.', days: 5, time: '', photo: 4, price: '' },
]

// Days from today. The reference customers see is the first eight characters of the ID.
const ORDERS: {
  id: string; customer: string; days: number; delivery?: boolean; status: RequestStatus; notes?: string; items: [ProductName, number][]
}[] = [
  { id: 'demo1001', customer: 'Alex Sample', days: 2, status: 'requested', notes: 'Please write “Happy birthday” on the cake.', items: [['Celebration cake', 1], ['Chocolate chip cookie', 12]] },
  { id: 'demo1002', customer: 'Jamie Sample', days: 3, delivery: true, status: 'requested', items: [['Cinnamon roll', 24]] },
  { id: 'demo1003', customer: 'Riley Sample', days: 1, status: 'confirmed', items: [['Sourdough loaf', 4], ['Butter croissant', 12]] },
  { id: 'demo1004', customer: 'Morgan Sample', days: 1, status: 'confirmed', items: [['Celebration cake', 1]] },
  { id: 'demo0901', customer: 'Riley Sample', days: -6, status: 'completed', items: [['Sourdough loaf', 6], ['Butter croissant', 12]] },
  { id: 'demo0902', customer: 'Casey Sample', days: -5, status: 'completed', items: [['Celebration cake', 1], ['Chocolate chip cookie', 12]] },
  { id: 'demo0904', customer: 'Alex Sample', days: -5, status: 'completed', items: [['Cinnamon roll', 24]] },
  { id: 'demo0905', customer: 'Jamie Sample', days: -4, status: 'completed', delivery: true, items: [['Butter croissant', 18], ['Sourdough loaf', 4]] },
  { id: 'demo0906', customer: 'Morgan Sample', days: -4, status: 'completed', items: [['Chocolate chip cookie', 24]] },
  { id: 'demo0907', customer: 'Riley Sample', days: -3, status: 'completed', items: [['Celebration cake', 1]] },
  { id: 'demo0908', customer: 'Casey Sample', days: -3, status: 'completed', items: [['Cinnamon roll', 12], ['Chocolate chip cookie', 12]] },
  { id: 'demo0909', customer: 'Drew Sample', days: -2, status: 'completed', delivery: true, items: [['Sourdough loaf', 8], ['Butter croissant', 12]] },
  { id: 'demo0910', customer: 'Alex Sample', days: -2, status: 'completed', items: [['Celebration cake', 2]] },
  { id: 'demo0911', customer: 'Jamie Sample', days: -1, status: 'completed', items: [['Cinnamon roll', 18], ['Chocolate chip cookie', 24]] },
  { id: 'demo0912', customer: 'Morgan Sample', days: -1, status: 'completed', items: [['Butter croissant', 24]] },
  { id: 'demo0913', customer: 'Riley Sample', days: 0, status: 'completed', items: [['Sourdough loaf', 4], ['Cinnamon roll', 12]] },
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

  const photos = new Map<string, string>()
  const pictures = []
  for (const { file, caption, product } of PHOTOS) {
    const { id } = await store.createPhoto(bakery.id, { contentType: 'image/jpeg', bytes: new Uint8Array(1), caption }, created)
    photos.set(id, `/demo/${file}.jpg`)
    pictures.push({ id, name: product })
  }
  for (const { sold: _sold, ...product } of PRODUCTS) {
    await store.createCatalogItem(bakery.id, { ...product, photoUrl: '', photoId: row(pictures, product.name).id, fulfillment: 'both', listedOnShop: true }, created)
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

  // A working week of finished pickup orders, so the sample report is not just two sales.
  const WEEK: [ProductName, number][][] = [
    [['Butter croissant', 12]], [['Chocolate chip cookie', 24]], [['Cinnamon roll', 12]], [['Sourdough loaf', 4]],
    [['Celebration cake', 1]], [['Butter croissant', 18], ['Chocolate chip cookie', 12]],
  ]
  const extra = Array.from({ length: 28 }, (_, index) => ({
    id: `demo08${String(index + 1).padStart(2, '0')}`,
    customer: ['Alex Sample', 'Jamie Sample', 'Riley Sample', 'Casey Sample', 'Morgan Sample', 'Drew Sample'][index % 6],
    days: -(index % 7),
    items: WEEK[index % WEEK.length],
    status: 'completed' as const,
    delivery: false,
    notes: '',
  }))

  for (const { id, customer, days, delivery, status, notes = '', items } of [...ORDERS, ...extra]) {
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

  // Two weeks of daily totals, ending the day before the sample file starts. Each location's
  // sales are their own import, as they would be from two registers.
  const sales = Array.from({ length: 14 }, (_, index) => index + 2).flatMap((ago) =>
    PRODUCTS.map(({ name, priceCents, sold }, position) => {
      const total = Math.max(2, sold + (ago * 7 + position * 3) % 9 - 4)
      const main = Math.round(total * 0.6)
      return { itemName: name, priceCents, soldOn: day(-ago), split: [main, total - main] }
    }))
  for (const [index, location] of locations.entries()) {
    await store.importSales(bakery.id, sales.map(({ itemName, priceCents, soldOn, split }) => (
      { itemName, quantity: split[index], revenueCents: split[index] * priceCents, soldOn, locationId: location.id }
    )), new Date(now.getTime() - (locations.length - index) * 60_000).toISOString())
  }

  await generateCampaignDraft(store, DEMO_ACTOR, {
    catalogItemId: row(catalog, 'Cinnamon roll').id, ownerNote: 'Baked every Saturday morning.',
  })

  for (const { title, detail, days, time, photo, price, approved } of POSTS) {
    const plan = planOf({
      plannedOn: day(days), plannedTime: time, photoId: pictures[photo].id, price, pickup: 'Main Street, until we sell out', channels: ['facebook', 'instagram'],
    })
    const { id } = await saveCampaignDraft(store, DEMO_ACTOR, { title, detail, ...plan, posts: writePosts({ title, detail, plan, bakery: bakery.name }) })
    if (approved) await approveCampaignDraft(store, DEMO_ACTOR, id)
  }
  await saveIdea(store, DEMO_ACTOR, {
    name: 'Brown butter cookies', topic: 'Cookies', url: '', notes: 'Try browning half the butter and compare.', date: '',
    test: { price: 3, a: { change: 'All plain butter', cost: 19.2, made: 24 }, b: { change: 'Half browned butter', cost: 22.8, made: 24 }, notes: 'B had more flavor and spread a little less.', pick: 'b' },
  })

  return { store, membership, today, photos, sampleCsv: sampleCsv(day(-1)) }
}

export type SampleBakery = Awaited<ReturnType<typeof createSampleBakery>>
