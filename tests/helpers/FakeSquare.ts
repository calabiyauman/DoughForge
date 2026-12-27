import { squareOAuth, type Square, type SquareConfig } from '@/lib/connections/square'
import { squareReads } from '@/lib/connections/squareReads'

type Json = Record<string, unknown>

interface Merchant {
  name: string
  locations: Json[]
  // By location ID.
  orders: Record<string, Json[]>
}

export const sandbox: SquareConfig = {
  environment: 'sandbox', applicationId: 'sandbox-sq0idb-TEST', secret: 'sandbox-sq0csb-APP-SECRET',
  redirectUri: 'http://localhost:3000/api/workspace/connections/square/callback',
}

const usd = (amount: number, currency = 'USD') => ({ amount, currency })

export function location(id: string, changes: Json = {}): Json {
  return {
    id, name: `Shop ${id}`, address: { address_line_1: 'PERSONAL street', country: 'US' }, timezone: 'America/New_York', status: 'ACTIVE',
    merchant_id: 'M-ONE', country: 'US', currency: 'USD', phone_number: 'PERSONAL phone', business_name: 'Corner Bakery', ...changes,
  }
}

interface Amounts {
  name?: string
  quantity?: string
  // Before discounts and tax.
  gross?: number
  discount?: number
  tax?: number
  currency?: string
  // Anything else to add to, or replace in, what Square would send.
  raw?: Json
}

function line(uid: string, { name = 'Sourdough', quantity = '1', gross = 900, discount = 0, tax = 0, currency, raw = {} }: Amounts, grossField: string): Json {
  return {
    uid, name, quantity, item_type: 'ITEM', note: 'PERSONAL note', variation_name: 'Regular', base_price_money: usd(gross, currency),
    [grossField]: usd(gross, currency), total_discount_money: usd(discount, currency), total_tax_money: usd(tax, currency),
    total_money: usd(gross - discount + tax, currency), total_service_charge_money: usd(0, currency), ...raw,
  }
}

// Carries the personal fields a real order can have, so the tests can show they go nowhere.
export function squareOrder(id: string, closedAt: string, lines: Amounts[] = [{}], raw: Json = {}): Json {
  return {
    id, state: 'COMPLETED', created_at: closedAt, updated_at: closedAt, closed_at: closedAt, customer_id: 'PERSONAL customer', ticket_name: 'PERSONAL ticket',
    fulfillments: [{ type: 'PICKUP', pickup_details: { recipient: { display_name: 'PERSONAL name', email_address: 'PERSONAL email' } } }],
    tenders: [{ id: 'T1', type: 'CARD', tip_money: usd(150), card_details: { card: { last_4: 'PERSONAL card' } } }], total_tip_money: usd(150),
    ...(lines.length && { line_items: lines.map((entry, index) => line(`${id}-line-${index + 1}`, entry, 'gross_sales_money')) }), ...raw,
  }
}

export function returned(id: string, lines: Amounts[], sourceOrderId?: string): Json {
  return {
    returns: [{
      uid: `${id}-return`, ...(sourceOrderId && { source_order_id: sourceOrderId }),
      return_line_items: lines.map((entry, index) => line(`${id}-back-${index + 1}`, entry, 'gross_return_money')),
    }],
    refunds: [{ id: 'R1', tender_id: 'T1', reason: 'PERSONAL reason', amount_money: usd(100), status: 'APPROVED' }],
  }
}

export const customAmount = { item_type: 'CUSTOM_AMOUNT', name: undefined, variation_name: undefined, base_price_money: undefined }

// An invented stand-in for Square's sandbox. Addresses, headers, requests and replies follow
// the reference pages for version 2026-12-16. It refuses requests those pages rule out.
export class FakeSquare {
  readonly requests: Array<{ path: string; headers: Record<string, string>; body: Json }> = []
  readonly codes = new Map<string, string>()
  readonly access = new Map<string, string>()
  readonly refresh = new Map<string, string>()
  readonly merchants: Record<string, Merchant> = {
    'M-ONE': { name: 'Corner Bakery LLC', locations: [location('L1')], orders: {} },
    'M-TWO': { name: 'Someone Else’s Cafe', locations: [location('L9')], orders: {} },
  }
  status = 200
  // Replies to use instead of the real ones, first in, first out. Null answers as normal.
  readonly next: Array<Response | null> = []
  readonly waits: number[] = []
  granted = ['MERCHANT_PROFILE_READ', 'ORDERS_READ']
  pageSize = 2
  onRefresh: () => Promise<void> = async () => undefined
  private issued = 0
  private readonly queries = new Map<string, string>()

  // The seller pressing Allow.
  allow(merchantId: string): string {
    const code = `CODE-${++this.issued}`
    this.codes.set(code, merchantId)
    return code
  }

  revokeAll(merchantId: string) {
    for (const tokens of [this.access, this.refresh]) for (const [token, owner] of tokens) if (owner === merchantId) tokens.delete(token)
  }

  private error(status: number, code: string) {
    return Response.json({ errors: [{ category: 'API_ERROR', code, detail: 'SECRET provider detail' }] }, { status })
  }

  readonly fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const { pathname, hostname } = new URL(String(url))
    if (hostname !== 'connect.squareupsandbox.com') throw new Error('The fake only stands in for the sandbox.')
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, string | boolean> : {}
    const headers = init?.headers as Record<string, string>
    this.requests.push({ path: pathname, headers, body })
    if (headers['Square-Version'] !== '2026-12-16') return this.error(400, 'BAD_REQUEST')
    const planned = this.next.shift()
    if (planned) return planned
    if (this.status !== 200) return this.error(this.status, 'INTERNAL_SERVER_ERROR')
    if (pathname === '/oauth2/revoke') return this.revoke(body)
    if (pathname === '/oauth2/token') return this.token(body)

    const id = this.access.get(headers.Authorization?.replace('Bearer ', ''))
    if (!id) return this.error(401, 'UNAUTHORIZED')
    const { name, locations } = this.merchants[id]
    switch (`${init?.method} ${pathname}`) {
      case 'POST /oauth2/token/status': return Response.json({ scopes: this.granted, expires_at: '2027-01-01T00:00:00Z', client_id: sandbox.applicationId, merchant_id: id })
      case 'GET /v2/merchants/me': return Response.json({ merchant: { id, business_name: name, country: 'US', language_code: 'en-US', currency: 'USD', status: 'ACTIVE' } })
      case 'GET /v2/locations': return Response.json({ locations })
      case 'POST /v2/orders/search': return this.search(this.merchants[id], body)
      default: return this.error(404, 'NOT_FOUND')
    }
  }) as typeof fetch

  private async token(body: Record<string, string | boolean>) {
    let merchantId: string | undefined
    if (body.grant_type === 'authorization_code') {
      merchantId = this.codes.get(String(body.code))
      this.codes.delete(String(body.code))
    } else {
      await this.onRefresh()
      merchantId = this.refresh.get(String(body.refresh_token))
    }
    if (!merchantId || body.client_secret !== sandbox.secret) return Response.json({ message: 'SECRET provider detail' }, { status: 401 })
    const number = ++this.issued
    const [accessToken, refreshToken] = [`SECRET-access-${number}`, body.grant_type === 'refresh_token' ? String(body.refresh_token) : `SECRET-refresh-${number}`]
    this.access.set(accessToken, merchantId)
    this.refresh.set(refreshToken, merchantId)
    return Response.json({
      access_token: accessToken, token_type: 'bearer', expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
      merchant_id: merchantId, refresh_token: refreshToken, short_lived: false,
    })
  }

  private revoke(body: Record<string, string | boolean>) {
    const merchantId = body.merchant_id ? String(body.merchant_id) : this.access.get(String(body.access_token))
    if (!merchantId) return Response.json({}, { status: 401 })
    if (body.revoke_only_access_token) this.access.delete(String(body.access_token))
    else this.revokeAll(merchantId)
    return Response.json({ success: true })
  }

  private search({ orders, locations }: Merchant, { cursor, ...original }: Json) {
    const { location_ids: ids, limit, return_entries: entries, query } = original as {
      location_ids: string[]; limit: number; return_entries: boolean
      query: { filter: { date_time_filter: { closed_at: { start_at: string; end_at: string } }; state_filter: { states: string[] } }; sort: { sort_field: string } }
    }
    const { closed_at: range } = query.filter.date_time_filter
    if (entries || ids.length < 1 || ids.length > 10 || limit > 1000 || query.sort.sort_field !== 'CLOSED_AT' || !query.filter.state_filter.states.length
      || !ids.every(id => locations.some(entry => entry.id === id))) return this.error(400, 'BAD_REQUEST')
    // A page marker only works with the query it came from.
    if (cursor && this.queries.get(String(cursor)) !== JSON.stringify(original)) return this.error(400, 'INVALID_CURSOR')
    const start = cursor ? Number(String(cursor).split('-')[1]) : 0
    const time = (value: unknown) => Date.parse(String(value))
    const found = ids.flatMap(id => (orders[id] ?? []).map(order => ({ location_id: id, ...order }) as Json))
      .filter(order => query.filter.state_filter.states.includes(String(order.state)))
      // Both ends are included. An unreadable time is let through, to test what happens to it.
      .filter(order => !(time(order.closed_at) < time(range.start_at) || time(order.closed_at) > time(range.end_at)))
      .sort((a, b) => time(a.closed_at) - time(b.closed_at))
    const end = start + this.pageSize
    const marker = `PAGE-${end}-${++this.issued}`
    if (end < found.length) this.queries.set(marker, JSON.stringify(original))
    return Response.json({ ...(found.length && { orders: found.slice(start, end) }), ...(end < found.length && { cursor: marker }) })
  }

  get service(): Square {
    return { ...squareOAuth(sandbox, this.fetch), ...squareReads(sandbox, this.fetch, async ms => { this.waits.push(ms) }) }
  }
}
