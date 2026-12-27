import {
  choice, customerName, date, id, invalid, label, nullable, own, page, paged, read, reference, type Scope, text,
} from '@/lib/assistant/domain'
import { addCalendarDays } from '@/lib/trends/dates'
import { planningCalendar } from '@/lib/trends/planner'
import { ANALYTICS_RETENTION_DAYS } from '@/lib/workspace/analytics'
import { dailyCapacityForLocation, reservedQuantity } from '@/lib/workspace/capacity'
import { WorkspaceNotFoundError } from '@/lib/workspace/errors'
import { orderReference, ordersByReference } from '@/lib/workspace/orderReference'
import { buildProductionList } from '@/lib/workspace/productionList'
import { buildLocalBakeryReport } from '@/lib/workspace/reporting'
import { roundQuantity, salePartlyWithin, saleWithin, sumQuantity } from '@/lib/workspace/sales'
import { calendarDateInTimeZone, listBakeryAnalytics, listInvoices, listShopRequests } from '@/lib/workspace/service'
import { INVOICE_STATUSES, REQUEST_STATUSES, type SalesRow } from '@/lib/workspace/types'

const query = nullable(text(80))
const locationId = nullable(id)

function plainName(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').replace(/’/g, "'").toLowerCase()
}

// Gives a word and its plural the same form: rolls and roll, cookies and cookie, loaves and loaf.
function wordForms(value: string) {
  return (value.match(/[\p{L}\p{N}]+/gu) ?? []).map(word =>
    word.replace(/(?<!s)s$/, '').replace(/e$/, '').replace(/v$/, 'f').replace(/y$/, 'i'))
}

// Part of the name, or the same words in singular or plural. The model asks for
// “cinnamon rolls” when the product is saved as “Cinnamon Roll”.
function matches(name: string, search: string | null) {
  if (search === null) return true
  const saved = plainName(label(name))
  const wanted = plainName(search)
  if (saved.includes(wanted)) return true
  const words = wordForms(wanted)
  const savedWords = wordForms(saved)
  return words.length > 0 && words.every(word => savedWords.includes(word))
}

async function locations({ store, bakeryId }: Scope, selected: string | null) {
  const rows = own(bakeryId, await store.listLocations(bakeryId))
  if (selected && !rows.some(row => row.id === selected)) throw new WorkspaceNotFoundError()
  return rows
}

async function orders({ store, actor, bakeryId }: Scope) {
  return own(bakeryId, await listShopRequests(store, actor, bakeryId))
}

function salesPeriod(sales: SalesRow[], startDate: string, endDate: string) {
  const rows = sales.filter(row => saleWithin(row, startDate, endDate))
  return {
    startDate, endDate, rowCount: rows.length,
    quantity: sumQuantity(rows),
    revenueCents: rows.reduce((sum, row) => sum + row.revenueCents, 0),
    // Totals for longer periods that only partly overlap; not included above.
    excludedPeriodTotals: sales.filter(row => salePartlyWithin(row, startDate, endDate)).length,
  }
}

// Explicit projections only: customer names on orders, but no contact details, notes,
// tenant snapshots, import packs, campaign bodies, ad IDs, tracking paths or image URLs.
export const reads = {
  get_bakery_profile: read(
    'Bakery name, local date, timezone, weekly goals, hours, storefront settings and location IDs.',
    ['read-bakery'], {},
    async ctx => {
      const { bakery } = ctx
      const shop = bakery.storefront
      return {
        name: label(bakery.name), timezone: bakery.timezone, today: calendarDateInTimeZone(new Date(), bakery.timezone),
        tone: bakery.tone, defaultLeadTimeHours: bakery.defaultLeadTimeHours,
        weeklyOrders: bakery.goals.weeklyOrders, weeklyRevenueCents: bakery.goals.weeklyRevenueCents,
        hours: bakery.hours.slice(0, 7).map(({ day, closed, open, close }) => closed ? { day, closed } : { day, open, close }),
        storefront: {
          enabled: shop.enabled, siteEnabled: shop.siteEnabled, earliestRequestDate: shop.earliestRequestDate,
          deliveryFeeCents: shop.deliveryFeeCents, freeDeliveryOverCents: shop.freeDeliveryOverCents,
          shopAvailableFrom: shop.shopAvailableFrom, shopAvailableUntil: shop.shopAvailableUntil,
          seasonalStartsOn: shop.seasonalStartsOn, seasonalEndsOn: shop.seasonalEndsOn,
        },
        locations: (await locations(ctx, null)).slice(0, 8).map(row => ({
          locationId: id.parse(row.id), name: label(row.name), city: label(row.city), region: label(row.region),
          eventDiscovery: row.events?.enabled === true,
        })),
      }
    },
  ),

  list_catalog: read(
    'Products, IDs, prices, costs, lead times and default daily capacity (0 = uncapped; get_capacity has each location); 15 per page, by name. Filter by name or null.',
    ['read-catalog'], { query, page },
    async ({ store, bakeryId }, args) => {
      const rows = own(bakeryId, await store.listCatalog(bakeryId)).filter(row => matches(row.name, args.query))
      const { rows: shown, ...position } = paged(rows, args.page, 15)
      return {
        ...position,
        products: shown.map(row => ({
          catalogItemId: id.parse(row.id), name: label(row.name), priceCents: row.priceCents, costCents: row.costCents,
          dailyCapacity: row.dailyCapacity, leadTimeHours: row.leadTimeHours, fulfillment: row.fulfillment,
          listedOnShop: row.listedOnShop, seasonal: row.seasonal,
        })),
      }
    },
  ),

  get_capacity: read(
    'Reservations and remaining capacity on one date at one location; 15 products per page. Product name filter or null; null remaining = uncapped.',
    ['read-catalog', 'read-requests'], { date, locationId: id, query, page },
    async (ctx, args) => {
      await locations(ctx, args.locationId)
      const [items, requests] = await Promise.all([ctx.store.listCatalog(ctx.bakeryId), orders(ctx)])
      const rows = own(ctx.bakeryId, items).filter(row => matches(row.name, args.query))
      const { rows: shown, ...position } = paged(rows, args.page, 15)
      return {
        date: args.date, locationId: args.locationId, ...position,
        products: shown.map(row => {
          const limit = dailyCapacityForLocation(row, args.locationId)
          const reserved = reservedQuantity(requests, row.id, args.date, args.locationId)
          return { name: label(row.name), limit, reserved, remaining: limit ? Math.max(0, limit - reserved) : null }
        }),
      }
    },
  ),

  list_inventory: read(
    'Ingredient IDs, units, stock and costs; 20 per page, by name. Filter by ingredient name or null.',
    ['read-inventory'], { query, page },
    async ({ store, bakeryId }, args) => {
      const rows = own(bakeryId, await store.listIngredients(bakeryId)).filter(row => matches(row.name, args.query))
      const { rows: shown, ...position } = paged(rows, args.page, 20)
      return {
        ...position, outOfStock: rows.filter(row => row.onHandQuantity <= 0).length,
        ingredients: shown.map(row => ({
          ingredientId: id.parse(row.id), name: label(row.name), unit: row.unit,
          onHandQuantity: row.onHandQuantity, costPerUnitCents: row.costPerUnitCents,
        })),
      }
    },
  ),

  list_recipes: read(
    'Recipe yields and batch ingredient quantities with IDs; 4 per page. Shows the first 12 lines of each recipe, or every line when the filter matches one product. Filter by product name or null.',
    ['read-inventory', 'read-catalog'], { query, page },
    async ({ store, bakeryId }, args) => {
      const rows = own(bakeryId, await store.listRecipes(bakeryId)).filter(row => matches(row.catalogItemName, args.query))
      const { rows: shown, ...position } = paged(rows, args.page, 4)
      return {
        ...position,
        recipes: shown.map(row => ({
          catalogItemId: id.parse(row.catalogItemId), product: label(row.catalogItemName), yieldQuantity: row.yieldQuantity, ingredientCount: row.ingredients.length,
          ingredients: row.ingredients.slice(0, rows.length === 1 ? 40 : 12).map(line => ({
            ingredientId: id.parse(line.ingredientId), name: label(line.name), quantity: line.quantity, unit: line.unit,
          })),
        })),
      }
    },
  ),

  list_orders: read(
    'Find orders and waitlisted requests by customer name, short reference, date, status, item name or location; 10 per page, newest first, with counts by status. Null customer = name withheld. Set unwanted filters to null.',
    ['read-requests'],
    { customer: query, reference: nullable(reference), date: nullable(date), status: nullable(choice(REQUEST_STATUSES)), item: query, locationId, page },
    async (ctx, args) => {
      if (args.locationId) await locations(ctx, args.locationId)
      const all = await orders(ctx)
      const rows = (args.reference ? ordersByReference(all, args.reference) : all).filter(row =>
        (!args.date || row.preferredDate === args.date) && (!args.status || row.status === args.status)
        && (!args.customer || plainName(customerName(row.customerName) ?? '').includes(plainName(args.customer)))
        && (!args.item || row.items.some(line => matches(line.name, args.item)))
        && (!args.locationId || row.locationId === args.locationId))
      const { rows: shown, ...position } = paged(rows, args.page, 10)
      return {
        ...position,
        counts: Object.fromEntries(REQUEST_STATUSES.map(status => [status, rows.filter(row => row.status === status).length])),
        requests: shown.map(row => ({
          reference: orderReference(row.id), customer: customerName(row.customerName), date: date.parse(row.preferredDate), status: row.status, fulfillment: row.fulfillment,
          locationId: row.locationId ? id.parse(row.locationId) : null,
          totalCents: row.estimatedSubtotalCents + row.estimatedDeliveryFeeCents, lineCount: row.items.length, items: row.items.slice(0, 4).map(line => ({ name: label(line.name), quantity: line.quantity })),
        })),
      }
    },
  ),

  get_production: read(
    'Confirmed and ready production quantities, ingredient needs, shortages and missing recipes. Null date = today, null location = all.',
    ['read-requests', 'read-inventory', 'read-catalog'], { date: nullable(date), locationId },
    async (ctx, args) => {
      const { store, bakery, bakeryId } = ctx
      const branches = await locations(ctx, args.locationId)
      const day = args.date ?? calendarDateInTimeZone(new Date(), bakery.timezone)
      const [requests, recipes, stock] = await Promise.all([orders(ctx), store.listRecipes(bakeryId), store.listIngredients(bakeryId)])
      const list = buildProductionList(bakery, requests, day, own(bakeryId, recipes), own(bakeryId, stock), args.locationId ?? '', branches)
      return {
        date: day, orderCount: list.orders.length, productCount: list.items.length, ingredientCount: list.ingredients.length,
        products: list.items.slice(0, 15).map(row => ({ name: label(row.name), quantity: row.quantity })),
        missingRecipeCount: list.missingRecipes.length, missingRecipes: list.missingRecipes.slice(0, 15).map(label),
        shortages: list.ingredients.filter(row => row.shortfall > 0).length,
        needs: list.ingredients.sort((a, b) => b.shortfall - a.shortfall).slice(0, 15).map(row => ({
          name: label(row.name), unit: row.unit, needed: row.quantityNeeded, onHand: row.onHandQuantity, shortfall: row.shortfall,
        })),
      }
    },
  ),

  get_sales: read(
    'Inclusive imported sales totals, net of refunds, and leading matched catalog products by revenue. Excludes shop requests.',
    ['read-sales', 'read-catalog'], { startDate: date, endDate: date },
    async ({ store, bakeryId }, { startDate, endDate }) => {
      if (startDate > endDate) invalid('Start date must be on or before end date.')
      const [sales, catalog] = await Promise.all([store.listSales(bakeryId), store.listCatalog(bakeryId)])
      const rows = own(bakeryId, sales)
      const products = new Map(own(bakeryId, catalog).map(item =>
        [item.name.trim().toLowerCase(), { name: label(item.name), quantity: 0, revenueCents: 0 }]))
      for (const row of rows) {
        if (!saleWithin(row, startDate, endDate)) continue
        const item = products.get(row.itemName.trim().toLowerCase())
        if (!item) continue
        item.quantity = roundQuantity(item.quantity + row.quantity)
        item.revenueCents += row.revenueCents
      }
      return {
        ...salesPeriod(rows, startDate, endDate),
        topMatchedProducts: [...products.values()].filter(item => item.quantity > 0)
          .sort((a, b) => b.revenueCents - a.revenueCents).slice(0, 10),
      }
    },
  ),

  get_report: read(
    'All-time local report: completed orders, imported revenue, contribution, repeat/lost orders, recorded ad spend and estimated time saved.',
    ['read-reports', 'read-catalog', 'read-sales', 'read-requests', 'read-campaigns', 'read-ads'], {},
    async ctx => {
      const { store, bakeryId, bakery } = ctx
      const [catalog, sales, requests, campaigns, ads] = await Promise.all([
        store.listCatalog(bakeryId), store.listSales(bakeryId), orders(ctx), store.listCampaigns(bakeryId), store.listAdSpend(bakeryId),
      ])
      const { profit, repeatSales, lostOrders, hoursSaved, adSpend } = buildLocalBakeryReport(
        bakery, own(bakeryId, catalog), own(bakeryId, sales), requests, own(bakeryId, campaigns), new Date(), own(bakeryId, ads),
      )
      return {
        completedOrders: hoursSaved.completedOrders, completedRequestItemRevenueCents: profit.completedRequestItemRevenueCents,
        deliveryFeeCents: profit.completedRequestDeliveryFeeCents, importedSalesRevenueCents: profit.importedSalesRevenueCents,
        itemRevenueCents: profit.itemRevenueCents, contributionCents: profit.contributionCents,
        knownContributionCents: profit.knownContributionCents, contributionStatus: profit.contributionStatus,
        repeatCustomerCount: repeatSales.repeatCustomerCount, repeatOrderCount: repeatSales.repeatOrderCount,
        declinedCount: lostOrders.declinedCount, waitlistedCount: lostOrders.waitlistedNeverConfirmedCount,
        estimatedHoursSaved: hoursSaved.estimatedHoursSaved, recordedAdSpendCents: adSpend.cents,
      }
    },
  ),

  list_campaigns: read(
    'Campaign counts and recent draft titles and statuses. Does not expose draft contents.',
    ['read-campaigns'], {},
    async ({ store, bakeryId }) => {
      const rows = own(bakeryId, await store.listCampaigns(bakeryId))
      return {
        total: rows.length, drafts: rows.filter(row => row.status === 'draft').length,
        recent: rows.slice(0, 12).map(row => ({
          title: label(row.title), status: row.status, updatedOnUTC: date.parse(row.updatedAt.slice(0, 10)),
        })),
      }
    },
  ),

  get_invoices: read(
    'Invoice counts and balance totals by status; excludes voids from outstanding balances. Read only.',
    ['read-invoices'], {},
    async ({ store, actor, bakeryId }) => {
      const invoices = own(bakeryId, await listInvoices(store, actor, bakeryId))
      return INVOICE_STATUSES.map(status => {
        const rows = invoices.filter(row => row.status === status)
        return {
          status, count: rows.length, totalCents: rows.reduce((sum, row) => sum + row.totalCents, 0),
          outstandingCents: status === 'void' ? 0 : rows.reduce((sum, row) => sum + row.balanceDueCents, 0),
        }
      })
    },
  ),

  get_trends: read(
    'Local imported sales trend (last 7 days including today vs previous 7) and seasonal calendar. No live external data.',
    ['read-bakery', 'read-sales'], {},
    async ({ store, bakeryId, bakery }) => {
      const { today, events } = planningCalendar(new Date(), bakery.timezone)
      const sales = own(bakeryId, await store.listSales(bakeryId))
      return {
        importedSales: {
          current: salesPeriod(sales, addCalendarDays(today, -6), today),
          previous: salesPeriod(sales, addCalendarDays(today, -13), addCalendarDays(today, -7)),
        },
        seasonalCalendar: events.slice(0, 6).map(({ name, date, planFrom }) => ({ name, date, planFrom })),
      }
    },
  ),

  get_analytics: read(
    'Retained bakery analytics event counts, including views, drafts and order starts/completions.',
    ['read-analytics'], {},
    async ({ store, actor, bakeryId }) => {
      const { counts } = await listBakeryAnalytics(store, actor, bakeryId)
      return { retentionDays: ANALYTICS_RETENTION_DAYS, counts }
    },
  ),
}
