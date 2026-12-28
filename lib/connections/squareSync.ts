import { createHash } from 'node:crypto'
import { isCalendarDate } from '@/lib/workspace/calendarDate'
import { WorkspaceError, WorkspaceNotFoundError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { CUSTOM_AMOUNT_REFUND, CUSTOM_AMOUNT_SALE, roundQuantity, sumQuantity } from '@/lib/workspace/sales'
import type { ParsedSale } from '@/lib/workspace/salesCsv'
import { planSales } from '@/lib/workspace/salesImport'
import { knownPlace } from '@/lib/workspace/salesLocations'
import { calendarDateInTimeZone } from '@/lib/workspace/service'
import type { WorkspaceStore } from '@/lib/workspace/store'
import type { SalesRow, WorkspaceActor } from '@/lib/workspace/types'
import { audited, liveConnection, requireConnectionRole, tryLater, withAccess, type Connections } from './service'
import type { Square, SquareLocation, SquareOrder } from './square'
import type { ConnectionRecord, LocationChoice } from './types'

const DAY = 86_400_000
export const MAX_SYNC_DAYS = 31
const MAX_LINES = 10_000
const MAX_PAGES = 200
// The route may run for 60 seconds. This leaves time for one slow page and the save.
const READ_BUDGET = 35_000
const MAX_NAME = 160

export interface SquareSyncInput {
  from: string
  to: string
  locations: LocationChoice[]
  acceptOverlap: boolean
  confirm: string
}

export interface SquareLocationOption {
  externalId: string
  name: string
  // Why this location can't be synced, if it can't.
  problem: string | null
  locationId: string
}

export interface LeftOut {
  giftCards: number
  otherCurrency: number
  // A line for a product, but with no name or one too long to save.
  unnamed: number
  refundsWithoutDetails: number
}

interface Tally {
  count: number
  revenueCents: number
}

export interface SquareSyncPreview {
  from: string
  to: string
  locations: Array<{ name: string; lines: number; revenueCents: number }>
  totals: { quantity: number; revenueCents: number }
  refunds: number
  // Money Square recorded without a product. It counts in the totals but belongs to no item.
  customAmounts: { sales: Tally; refunds: Tally }
  leftOut: LeftOut
  duplicates: number
  // Sales already saved for these dates that did not come from this sync, such as a CSV.
  overlap: number
  toImport: { count: number; quantity: number; revenueCents: number }
  sample: Array<Pick<ParsedSale, 'row' | 'itemName' | 'quantity' | 'revenueCents' | 'soldOn'>>
  confirm: string
}

export function parseSyncInput(value: Record<string, unknown>): SquareSyncInput {
  const { from, to, locations } = value
  if (typeof from !== 'string' || typeof to !== 'string' || !isCalendarDate(from) || !isCalendarDate(to) || from > to || from < '2000-01-01') {
    throw new WorkspaceValidationError(['Choose a real first and last day.'])
  }
  if ((Date.parse(to) - Date.parse(from)) / DAY >= MAX_SYNC_DAYS) {
    throw new WorkspaceValidationError([`Choose ${MAX_SYNC_DAYS} days or fewer at a time.`])
  }
  if (!Array.isArray(locations) || !locations.length || locations.length > 300) throw new WorkspaceValidationError(['Choose at least one Square location.'])
  const chosen = locations.map((entry: unknown) => {
    const { externalId, locationId } = (entry ?? {}) as Record<string, unknown>
    if (typeof externalId !== 'string' || !externalId || typeof locationId !== 'string' || !locationId) {
      throw new WorkspaceValidationError(['Choose a DoughForge location for each Square location.'])
    }
    return { externalId, locationId }
  })
  if (new Set(chosen.map(({ externalId }) => externalId)).size !== chosen.length) throw new WorkspaceValidationError(['Choose each Square location once.'])
  return { from, to, locations: chosen, acceptOverlap: value.acceptOverlap === true, confirm: typeof value.confirm === 'string' ? value.confirm : '' }
}

// Sales are dated by the clock at the Square location, not by UTC or the bakery's own zone.
function localDates(timeZone: string): ((instant: string) => string | null) | null {
  try {
    const format = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    return instant => {
      const time = Date.parse(instant)
      return Number.isNaN(time) ? null : format.format(time)
    }
  } catch {
    return null
  }
}

function locationProblem({ currency, timezone }: SquareLocation): string | null {
  if (currency !== 'USD') return 'DoughForge totals are in US dollars, and this location isn’t.'
  return timezone && localDates(timezone) ? null : 'Square has no time zone for this location.'
}

// One saved row per order line. Nothing about the customer, payment or staff exists in SquareOrder.
export function readOrders(orders: SquareOrder[], location: SquareLocation, from: string, to: string, leftOut: LeftOut): ParsedSale[] {
  const dateOf = localDates(location.timezone)
  const sales: ParsedSale[] = []
  for (const order of orders) {
    const soldOn = dateOf?.(order.closedAt)
    if (!soldOn || soldOn < from || soldOn > to) continue
    if (order.refundWithoutDetails) leftOut.refundsWithoutDetails += 1
    for (const line of order.lines) {
      const refund = line.kind === 'refund'
      const custom = line.type === 'custom-amount'
      // Staff can type anything as a custom amount's name, even a customer's, so it isn't kept.
      const itemName = custom ? (refund ? CUSTOM_AMOUNT_REFUND : CUSTOM_AMOUNT_SALE) : line.name
      if (line.type === 'gift-card') leftOut.giftCards += 1
      else if (line.currency !== 'USD') leftOut.otherCurrency += 1
      else if (!itemName || itemName.length > MAX_NAME) leftOut.unnamed += 1
      else {
        const sign = refund ? -1 : 1
        sales.push({
          row: 0, itemName, soldOn, refund,
          // `|| 0` keeps a zero from becoming minus zero. A custom amount has no units to count.
          quantity: custom ? 0 : roundQuantity(sign * line.quantity) || 0,
          revenueCents: sign * line.netMinor || 0,
          // The same shape a CSV's order and line IDs take, so equal IDs match exactly.
          source: JSON.stringify([order.id, line.id]),
          origin: 'square',
        })
      }
    }
  }
  return sales
}

async function readLocation(
  square: Square, token: string, location: SquareLocation, { from, to }: SquareSyncInput, leftOut: LeftOut, limit: { room: number; deadline: number },
): Promise<ParsedSale[]> {
  // A day wider at each end covers every time zone. readOrders keeps only the chosen local dates.
  const query = {
    locationId: location.id,
    startAt: new Date(Date.parse(from) - DAY).toISOString(),
    endAt: new Date(Math.min(Date.parse(to) + 2 * DAY, Date.now())).toISOString(),
  }
  const sales: ParsedSale[] = []
  const cursors = new Set<string>()
  const seen = new Set<string>()
  let cursor: string | undefined
  do {
    const page = await square.completedOrders(token, { ...query, ...(cursor && { cursor }) })
    // An order repeated on a later page is the same order, not a second sale.
    const orders = page.orders.filter(({ id }) => !seen.has(id) && seen.add(id))
    sales.push(...readOrders(orders, location, from, to, leftOut))
    if (sales.length > limit.room || cursors.size >= MAX_PAGES || Date.now() > limit.deadline) throw new WorkspaceValidationError(['There are too many sales in this period. Choose fewer days.'])
    cursor = page.cursor
    // A repeated page marker would loop forever and count sales twice.
    if (cursor && cursors.has(cursor)) throw tryLater('square')
    if (cursor) cursors.add(cursor)
  } while (cursor)
  return sales
}

function overlaps(rows: SalesRow[], matched: ReadonlySet<string>, from: string, to: string): number {
  return rows.filter(row => row.origin !== 'square' && !matched.has(row.id) && (row.periodStart ?? row.soldOn) <= to && row.soldOn >= from).length
}

async function syncContext(workspace: WorkspaceStore, connections: Connections, actor: WorkspaceActor, bakeryId?: string) {
  const membership = await requireConnectionRole(workspace, actor, bakeryId, 'sync-connections')
  const bakery = await workspace.getBakery(membership.bakeryId)
  if (!bakery) throw new WorkspaceNotFoundError('Bakery profile was not found.')
  const record = await liveConnection(connections, bakery.id, 'square')
  return { bakery, record, square: connections.providers.square as Square }
}

async function prepare(workspace: WorkspaceStore, connections: Connections, actor: WorkspaceActor, input: SquareSyncInput, bakeryId?: string) {
  const { bakery, record, square } = await syncContext(workspace, connections, actor, bakeryId)
  if (input.to > calendarDateInTimeZone(new Date(), bakery.timezone)) throw new WorkspaceValidationError(['Choose days up to today.'])
  const own = new Set((await workspace.listLocations(bakery.id)).map(({ id }) => id))
  if (!input.locations.every(({ locationId }) => own.has(locationId))) throw new WorkspaceValidationError(['Choose one of this bakery’s locations.'])

  const leftOut: LeftOut = { giftCards: 0, otherCurrency: 0, unnamed: 0, refundsWithoutDetails: 0 }
  const deadline = Date.now() + READ_BUDGET
  const { sales, locations } = await withAccess(connections, record, actor.userId, async token => {
    const available = new Map((await square.locations(token)).map(location => [location.id, location]))
    const sales: ParsedSale[] = []
    const locations: SquareSyncPreview['locations'] = []
    for (const { externalId, locationId } of input.locations) {
      const location = available.get(externalId)
      const problem = location ? locationProblem(location) : 'It’s no longer in this Square account.'
      if (!location || problem) throw new WorkspaceValidationError([`${location?.name ?? 'A Square location'} can’t be synced. ${problem}`])
      const found = await readLocation(square, token, location, input, leftOut, { room: MAX_LINES - sales.length, deadline })
      sales.push(...found.map(sale => ({ ...sale, locationId })))
      locations.push({ name: location.name, lines: found.length, revenueCents: found.reduce((sum, sale) => sum + sale.revenueCents, 0) })
    }
    return { sales: sales.map((sale, index) => ({ ...sale, row: index + 1 })), locations }
  })

  const [stored, places] = await Promise.all([workspace.listSales(bakery.id), workspace.listLocations(bakery.id)])
  const plan = planSales(bakery.id, sales, stored, false, places)
  // Sales known to be from a location that isn't being synced can't be the same ones.
  const syncing = new Set(input.locations.map(({ locationId }) => locationId))
  const overlap = overlaps(stored.filter(row => {
    const place = knownPlace(row, places)
    return !place || syncing.has(place)
  }), plan.matched, input.from, input.to)
  const cents = (rows: ParsedSale[]) => rows.reduce((sum, sale) => sum + sale.revenueCents, 0)
  const named = (name: string): Tally => {
    const rows = sales.filter(sale => sale.itemName === name)
    return { count: rows.length, revenueCents: cents(rows) }
  }
  const toImport = { count: plan.rows.length, quantity: sumQuantity(plan.adding), revenueCents: cents(plan.adding) }
  const preview: SquareSyncPreview = {
    from: input.from, to: input.to, locations, totals: { quantity: sumQuantity(sales), revenueCents: cents(sales) },
    refunds: sales.filter(sale => sale.refund).length,
    customAmounts: { sales: named(CUSTOM_AMOUNT_SALE), refunds: named(CUSTOM_AMOUNT_REFUND) }, leftOut, duplicates: plan.duplicates, overlap, toImport,
    sample: plan.adding.slice(0, 10).map(({ row, itemName, quantity, revenueCents, soldOn }) => ({ row, itemName, quantity, revenueCents, soldOn })),
    confirm: createHash('sha256').update(JSON.stringify([
      bakery.id, record.connectionId, input.from, input.to, input.locations, plan.importKey, plan.duplicates, overlap, leftOut, toImport,
    ])).digest('hex'),
  }
  return { bakery, record, preview, rows: plan.rows }
}

async function stillLive(connections: Connections, record: ConnectionRecord) {
  const current = await liveConnection(connections, record.bakeryId, record.provider)
  if (current.connectionId !== record.connectionId) throw new WorkspaceError(409, 'connection_changed', 'The Square connection changed. Check the sales again.')
  return current
}

export async function squareLocations(
  workspace: WorkspaceStore, connections: Connections, actor: WorkspaceActor, bakeryId?: string,
): Promise<SquareLocationOption[]> {
  const { record, square } = await syncContext(workspace, connections, actor, bakeryId)
  const chosen = new Map(record.locations.map(({ externalId, locationId }) => [externalId, locationId]))
  const found = await withAccess(connections, record, actor.userId, token => square.locations(token))
  return found.map(location => ({
    externalId: location.id, name: location.name, problem: locationProblem(location), locationId: chosen.get(location.id) ?? '',
  }))
}

export async function previewSquareSync(
  workspace: WorkspaceStore, connections: Connections, actor: WorkspaceActor, input: SquareSyncInput, bakeryId?: string,
): Promise<SquareSyncPreview> {
  const { record, preview } = await prepare(workspace, connections, actor, input, bakeryId)
  await connections.store.update(record, { locations: input.locations })
  return preview
}

// Reads Square again and saves only what the preview showed.
export async function confirmSquareSync(
  workspace: WorkspaceStore, connections: Connections, actor: WorkspaceActor, input: SquareSyncInput, bakeryId?: string,
): Promise<{ added: number; skipped: number }> {
  const { bakery, record, preview, rows } = await prepare(workspace, connections, actor, input, bakeryId)
  if (!input.confirm || input.confirm !== preview.confirm) {
    throw new WorkspaceError(409, 'sales_preview_changed', 'Square or your saved sales changed since your last check. Review the new numbers before importing.')
  }
  if (!rows.length) throw new WorkspaceValidationError(['There are no new sales to import for these days.'])
  if (preview.overlap && !input.acceptOverlap) {
    throw new WorkspaceValidationError(['Some of these days already have sales from another import. Confirm they are different sales first.'])
  }
  return audited(connections, record, 'sync', actor.userId, async () => {
    await stillLive(connections, record)
    const now = new Date()
    const added = (await workspace.importSales(bakery.id, rows, now.toISOString())).length
    const { from, to } = input
    await connections.store.update(record, { lastSync: { at: now, from, to, added } })
    const skipped = preview.duplicates + rows.length - added
    return { value: { added, skipped }, detail: { from, to, added, skipped } }
  })
}
