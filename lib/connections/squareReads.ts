import { setTimeout as sleep } from 'node:timers/promises'
import { SQUARE_VERSION, squareBase, type SquareConfig, type SquareLine, type SquareListing, type SquareLocation, type SquareOrder, type SquareReads } from './square'
import { ProviderError } from './types'

const PAGE_SIZE = 500
const TIMEOUT = 15_000
const RATE_LIMIT_RETRIES = 2
const LONGEST_WAIT_SECONDS = 5

type Shape = Record<string, unknown>

// Names the part of the reply that was wrong, never what Square sent.
function unexpected(part: string): never {
  throw new ProviderError('unexpected', part)
}

function object(value: unknown, part: string): Shape {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Shape : unexpected(part)
}

// Square leaves empty lists out of its replies.
function list(value: unknown, part: string): unknown[] {
  if (value == null) return []
  return Array.isArray(value) ? value : unexpected(part)
}

function required(value: unknown, part: string): string {
  return typeof value === 'string' && value.trim() ? value : unexpected(part)
}

function optional(value: unknown, part: string): string {
  if (value == null) return ''
  return typeof value === 'string' ? value.trim() : unexpected(part)
}

// Square sends quantities as text, such as "3" or "1.70000".
function quantity(value: unknown, part: string): number {
  return typeof value === 'string' && value.length <= 12 && /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : unexpected(part)
}

// A missing amount is never read as zero.
function money(value: unknown, part: string): { amount: number; currency: string } {
  const { amount, currency } = object(value, part)
  if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < 0) unexpected(part)
  if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) unexpected(part)
  return { amount, currency }
}

function lineType(value: unknown): SquareLine['type'] {
  switch (value) {
    case 'ITEM': return 'item'
    case 'CUSTOM_AMOUNT': return 'custom-amount'
    case 'GIFT_CARD': return 'gift-card'
    default: return unexpected('order line type')
  }
}

function readLine(value: unknown, kind: SquareLine['kind']): SquareLine {
  const line = object(value, 'order line')
  const gross = kind === 'sale' ? money(line.gross_sales_money, 'gross sales amount') : money(line.gross_return_money, 'gross return amount')
  const discount = money(line.total_discount_money, 'discount amount')
  const tax = money(line.total_tax_money, 'tax amount')
  const total = money(line.total_money, 'line total')
  if ([discount, tax, total].some(({ currency }) => currency !== gross.currency)) unexpected('line currency')
  let netMinor = gross.amount - discount.amount
  // Square takes tax that is included in the price out of gross sales, but does not say
  // it does so for returns. A return whose total has no room for its tax still includes it.
  if (kind === 'refund' && tax.amount) {
    const serviceCharge = line.total_service_charge_money == null ? 0 : money(line.total_service_charge_money, 'service charge amount').amount
    if (total.amount - serviceCharge === netMinor) netMinor -= tax.amount
  }
  if (netMinor < 0) unexpected('line net amount')
  return {
    id: required(line.uid, 'order line ID'), kind, type: lineType(line.item_type), name: optional(line.name, 'item name'),
    quantity: quantity(line.quantity, 'order line quantity'), netMinor, currency: gross.currency,
  }
}

function readOrder(value: unknown, locationId: string): SquareOrder {
  const order = object(value, 'order')
  if (order.location_id !== locationId) unexpected('order location')
  if (order.state !== 'COMPLETED') unexpected('order state')
  const closedAt = required(order.closed_at, 'order completion time')
  if (!/^\d{4}-\d{2}-\d{2}T/.test(closedAt) || Number.isNaN(Date.parse(closedAt))) unexpected('order completion time')
  const returned = list(order.returns, 'returns')
    .flatMap(entry => list(object(entry, 'return').return_line_items, 'returned lines'))
    .map(line => readLine(line, 'refund'))
  return {
    id: required(order.id, 'order ID'), closedAt,
    // An exchange has both: what was sold and what came back.
    lines: [...list(order.line_items, 'order lines').map(line => readLine(line, 'sale')), ...returned],
    refundWithoutDetails: list(order.refunds, 'refunds').length > 0 && !returned.length,
  }
}

function readLocation(value: unknown): SquareLocation {
  const location = object(value, 'location')
  return {
    id: required(location.id, 'location ID'), name: optional(location.name, 'location name') || 'Unnamed location',
    timezone: optional(location.timezone, 'location time zone'), currency: optional(location.currency, 'location currency'),
  }
}

// Field names are from Square's BusinessHoursPeriod reference. Times are local, and Square's own
// examples include "8:30:00", so the hour may have one digit. Anything else becomes a line a
// person has to correct, not an error or a guess.
function readBusinessHours(value: unknown): string[] {
  const { periods } = (value && typeof value === 'object' ? value : {}) as Shape
  if (!Array.isArray(periods)) return []
  return periods.slice(0, 21).map(period => {
    const { day_of_week: day, start_local_time: start, end_local_time: end } = (period && typeof period === 'object' ? period : {}) as Shape
    const known = typeof day === 'string' && /^(?:MON|TUE|WED|THU|FRI|SAT|SUN)$/.test(day)
    const [from, to] = [start, end].map(time => typeof time === 'string' && /^\d{1,2}:\d{2}(?::\d{2})?$/.test(time) ? time.padStart(time.length + 2 - time.indexOf(':'), '0') : '')
    return known && from && to ? `${day} ${from}–${to}` : `${known ? day : 'A day'} hours unclear`
  })
}

function readListing(value: unknown): SquareListing {
  const location = object(value, 'location')
  const address = location.address == null ? {} : object(location.address, 'location address')
  const part = (field: string) => optional(address[field], 'location address')
  return {
    id: required(location.id, 'location ID'), name: optional(location.name, 'location name') || 'Unnamed location',
    businessName: optional(location.business_name, 'business name'), description: optional(location.description, 'location description'),
    phone: optional(location.phone_number, 'location phone'), email: optional(location.business_email, 'location email'), website: optional(location.website_url, 'location website'),
    address: [...['address_line_1', 'address_line_2', 'address_line_3', 'locality'].map(part), [part('administrative_district_level_1'), part('postal_code')].filter(Boolean).join(' ')].filter(Boolean),
    hours: readBusinessHours(location.business_hours),
    instagram: optional(location.instagram_username, 'location Instagram name'), facebook: optional(location.facebook_url, 'location Facebook link'),
  }
}

export function squareReads({ environment }: Pick<SquareConfig, 'environment'>, send: typeof fetch = fetch, wait: (ms: number) => Promise<unknown> = sleep): SquareReads {
  async function call(method: 'GET' | 'POST', path: string, accessToken: string, body?: Shape): Promise<Shape> {
    for (let attempt = 0; ; attempt++) {
      let response: Response
      let raw: string
      try {
        response = await send(squareBase(environment) + path, {
          method, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT),
          headers: { 'Content-Type': 'application/json', 'Square-Version': SQUARE_VERSION, Authorization: `Bearer ${accessToken}` },
          ...(body && { body: JSON.stringify(body) }),
        })
        raw = await response.text()
      } catch {
        // The original error can hold the request, so it stops here.
        throw new ProviderError('unavailable')
      }
      if (response.status === 429) {
        if (attempt >= RATE_LIMIT_RETRIES) throw new ProviderError('limited')
        const asked = Number(response.headers.get('retry-after'))
        await wait(Math.min(asked > 0 ? asked : attempt + 1, LONGEST_WAIT_SECONDS) * 1000)
        continue
      }
      // Square answers 401 for access that has ended and 403 for a missing permission.
      if (response.status === 401 || response.status === 403) throw new ProviderError('rejected')
      if (response.status >= 500) throw new ProviderError('unavailable')
      if (!response.ok) unexpected(`status ${response.status}`)
      let reply: unknown
      try { reply = JSON.parse(raw) } catch { unexpected('reply') }
      const data = object(reply, 'reply')
      if (list(data.errors, 'errors').length) unexpected('errors')
      return data
    }
  }

  return {
    async account(accessToken) {
      const merchant = object((await call('GET', '/v2/merchants/me', accessToken)).merchant, 'merchant')
      return { id: required(merchant.id, 'merchant ID'), name: required(merchant.business_name, 'business name') }
    },
    async grantedScopes(accessToken) {
      const { scopes } = await call('POST', '/oauth2/token/status', accessToken)
      if (!Array.isArray(scopes)) unexpected('permissions')
      return scopes.map(scope => required(scope, 'permissions'))
    },
    async locations(accessToken) {
      return list((await call('GET', '/v2/locations', accessToken)).locations, 'locations').map(readLocation)
    },
    async listings(accessToken) {
      return list((await call('GET', '/v2/locations', accessToken)).locations, 'locations')
        .filter(entry => object(entry, 'location').status !== 'INACTIVE').map(readListing)
    },
    async completedOrders(accessToken, { locationId, startAt, endAt, cursor }) {
      // Later pages must repeat the original query. The sort has to match the date being
      // filtered, and sorting by completion time needs the state filter.
      const reply = await call('POST', '/v2/orders/search', accessToken, {
        location_ids: [locationId], limit: PAGE_SIZE, return_entries: false,
        query: {
          filter: { date_time_filter: { closed_at: { start_at: startAt, end_at: endAt } }, state_filter: { states: ['COMPLETED'] } },
          sort: { sort_field: 'CLOSED_AT', sort_order: 'ASC' },
        },
        ...(cursor && { cursor }),
      })
      const next = optional(reply.cursor, 'page marker')
      return { orders: list(reply.orders, 'orders').map(order => readOrder(order, locationId)), ...(next && { cursor: next }) }
    },
  }
}
