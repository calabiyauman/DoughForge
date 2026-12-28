import { addCalendarDays } from '@/lib/trends/dates'
import type { DemoWorld } from './backend'

const money = (cents: number) => (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })

// A short picture of the sample bakery for the demo assistant. No emails or phone numbers.
export async function demoBrief(world: DemoWorld) {
  const { store, membership: { bakeryId }, today } = world
  const bakery = await store.getBakery(bakeryId)
  const locations = await store.listLocations(bakeryId)
  const catalog = await store.listCatalog(bakeryId)
  const ingredients = await store.listIngredients(bakeryId)
  const requests = await store.listRequests(bakeryId)
  const sales = await store.listSales(bakeryId)
  if (!bakery) return 'Sample Street Bakery could not be loaded.'

  const start = addCalendarDays(today, -6)
  const week = sales.filter((row) => row.soldOn && row.soldOn >= start && row.soldOn <= today)
  const sold = new Map<string, { quantity: number; revenueCents: number }>()
  for (const row of week) {
    const current = sold.get(row.itemName) ?? { quantity: 0, revenueCents: 0 }
    sold.set(row.itemName, { quantity: current.quantity + row.quantity, revenueCents: current.revenueCents + row.revenueCents })
  }
  const weekSales = week.reduce((sum, row) => sum + row.revenueCents, 0)
  const completed = requests.filter((order) => order.status === 'completed' && order.preferredDate >= start && order.preferredDate <= today)
  const completedTotal = completed.reduce((sum, order) => sum + order.estimatedSubtotalCents, 0)
  const orders = requests
    .filter((order) => order.status !== 'completed' && order.status !== 'declined')
    .sort((a, b) => a.preferredDate.localeCompare(b.preferredDate))
    .map((order) => `${order.customerName}, ${order.status}, ${order.preferredDate}, ${order.items.map((item) => `${item.quantity} ${item.name}`).join(', ')}, ${money(order.estimatedSubtotalCents)}`)

  return [
    `${bakery.name} is a made-up bakery. Today is ${today}. Time zone ${bakery.timezone}.`,
    `Locations: ${locations.map((location) => `${location.name}, ${location.city}`).join('; ')}.`,
    `Weekly goals: ${bakery.goals.weeklyOrders} orders and ${money(bakery.goals.weeklyRevenueCents)} in sales.`,
    `Products: ${catalog.map((item) => `${item.name} at ${money(item.priceCents)}`).join('; ')}.`,
    `Stock: ${ingredients.map((item) => `${item.onHandQuantity} ${item.unit} ${item.name}`).join('; ')}.`,
    `Open orders: ${orders.join(' | ') || 'none'}.`,
    `Last 7 days, ${start} to ${today}: imported sales ${money(weekSales)}. ${completed.length} DoughForge orders completed, totaling ${money(completedTotal)}. Those order totals are separate from the imported sales.`,
    `Imported sales by product for those dates: ${[...sold].map(([name, total]) => `${name} ${total.quantity} sold for ${money(total.revenueCents)}`).join('; ') || 'none'}.`,
  ].join('\n')
}
