import { ProviderError, type ConnectionEnvironment, type OAuthProvider, type TokenGrant } from './types'

type Env = Record<string, string | undefined>

export interface SquareLocation {
  id: string
  name: string
  // IANA name, such as America/New_York.
  timezone: string
  currency: string
}

// What a seller tells customers about one location. Tax IDs, receipts and bank details never come through.
export interface SquareListing {
  id: string
  name: string
  // Empty when Square sent none, here and below.
  businessName: string
  description: string
  phone: string
  email: string
  website: string
  // One part per line, such as the street or the town.
  address: string[]
  // One line per opening period, such as "Mon 09:00–17:00".
  hours: string[]
  instagram: string
  facebook: string
}

export interface SquareLine {
  id: string
  kind: 'sale' | 'refund'
  // A custom amount is money without a product. A gift card is money held for later, not a sale.
  type: 'item' | 'custom-amount' | 'gift-card'
  // Empty when Square sent none.
  name: string
  quantity: number
  // After discounts, before tax, tips and service charges. In the currency's smallest
  // unit: cents for US dollars. Never negative, also for refunds.
  netMinor: number
  currency: string
}

// A completed order. Square records a refund as an order of its own, with its own date.
export interface SquareOrder {
  id: string
  closedAt: string
  lines: SquareLine[]
  // Money went back, but Square listed no returned lines to say for what.
  refundWithoutDetails: boolean
}

export interface SquareOrderQuery {
  locationId: string
  startAt: string
  endAt: string
  cursor?: string
}

// The calls that read a seller's data. An implementation returns only these fields, so
// customer and payment details never get past it.
export interface SquareReads {
  account(accessToken: string): Promise<{ id: string; name: string }>
  grantedScopes(accessToken: string): Promise<string[]>
  locations(accessToken: string): Promise<SquareLocation[]>
  // Open locations only.
  listings(accessToken: string): Promise<SquareListing[]>
  completedOrders(accessToken: string, query: SquareOrderQuery): Promise<{ orders: SquareOrder[]; cursor?: string }>
}

export type Square = OAuthProvider & SquareReads

export const SQUARE_CALLBACK_PATH = '/api/workspace/connections/square/callback'
export const SQUARE_SCOPES = ['MERCHANT_PROFILE_READ', 'ORDERS_READ'] as const
// The version shown in the reference pages this code was written from.
export const SQUARE_VERSION = '2026-12-16'
const TIMEOUT = 8_000

export function squareBase(environment: ConnectionEnvironment): string {
  switch (environment) {
    case 'sandbox': return 'https://connect.squareupsandbox.com'
    case 'production': return 'https://connect.squareup.com'
    default: {
      const exhaustive: never = environment
      return exhaustive
    }
  }
}

// The return address comes only from configuration, never from a request's Host header.
function callbackUrl(origin: string | undefined, environment: ConnectionEnvironment): string | null {
  let url: URL
  try { url = new URL(origin?.trim() ?? '') } catch { return null }
  const local = url.hostname === 'localhost'
  // Square requires HTTPS and no localhost in production. Its sandbox also allows local HTTP.
  const allowed = url.protocol === 'https:' ? !local || environment === 'sandbox' : url.protocol === 'http:' && local && environment === 'sandbox'
  return allowed && url.pathname === '/' && !url.search && !url.hash && !url.username && !url.password ? url.origin + SQUARE_CALLBACK_PATH : null
}

// Off unless every part is set, valid and from the same Square environment.
export function squareConfig(env: Env = process.env) {
  const environment = env.SQUARE_ENVIRONMENT?.trim()
  const applicationId = env.SQUARE_APPLICATION_ID?.trim()
  const secret = env.SQUARE_APPLICATION_SECRET?.trim()
  if ((environment !== 'sandbox' && environment !== 'production') || !applicationId || !secret) return null
  // Set by hand, only after a full run in the sandbox has passed.
  if (environment === 'production' && env.SQUARE_PRODUCTION_ENABLED?.trim() !== 'true') return null
  const matches = (value: string) => /^\S+$/.test(value) && value.startsWith('sandbox-') === (environment === 'sandbox')
  const redirectUri = callbackUrl(env.BETTER_AUTH_URL, environment)
  return matches(applicationId) && matches(secret) && redirectUri ? { environment, applicationId, secret, redirectUri } as const : null
}

export type SquareConfig = NonNullable<ReturnType<typeof squareConfig>>

function text(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) throw new ProviderError('unavailable')
  return value
}

export function squareOAuth({ environment, applicationId, secret, redirectUri }: SquareConfig, send: typeof fetch = fetch): Omit<OAuthProvider, keyof SquareReads> {
  const base = squareBase(environment)

  async function post(path: string, body: Record<string, unknown>, headers: Record<string, string> = {}): Promise<Record<string, unknown>> {
    let response: Response
    let reply: unknown
    try {
      response = await send(base + path, {
        method: 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT),
        headers: { 'Content-Type': 'application/json', 'Square-Version': SQUARE_VERSION, ...headers },
        body: JSON.stringify({ client_id: applicationId, ...body }),
      })
      reply = await response.json().catch(() => null)
    } catch {
      // The original error can hold the request, so it stops here.
      throw new ProviderError('unavailable')
    }
    if ([400, 401, 403].includes(response.status)) throw new ProviderError('rejected')
    if (!response.ok || !reply || typeof reply !== 'object') throw new ProviderError('unavailable')
    return reply as Record<string, unknown>
  }

  async function obtain(body: Record<string, unknown>, refreshToken?: string): Promise<TokenGrant> {
    const reply = await post('/oauth2/token', { client_secret: secret, ...body })
    const expiresAt = new Date(text(reply.expires_at))
    if (Number.isNaN(expiresAt.getTime())) throw new ProviderError('unavailable')
    const renewed = typeof reply.refresh_token === 'string' && reply.refresh_token.trim() ? reply.refresh_token : refreshToken
    return { accessToken: text(reply.access_token), refreshToken: text(renewed), accountId: text(reply.merchant_id), expiresAt }
  }

  async function revoke(body: Record<string, unknown>) {
    const reply = await post('/oauth2/revoke', body, { Authorization: `Client ${secret}` })
    if (reply.success !== true) throw new ProviderError('unavailable')
  }

  return {
    environment, redirectUri, scopes: SQUARE_SCOPES,
    authorizeUrl(state) {
      const query = new URLSearchParams({ client_id: applicationId, scope: SQUARE_SCOPES.join(' '), state })
      // Makes the seller sign in, so the right account is chosen. Square's sandbox does not support it.
      if (environment === 'production') query.set('session', 'false')
      return `${base}/oauth2/authorize?${query}`
    },
    exchange: code => obtain({ code, grant_type: 'authorization_code' }),
    refresh: refreshToken => obtain({ refresh_token: refreshToken, grant_type: 'refresh_token' }, refreshToken),
    revokeAccount: accountId => revoke({ merchant_id: accountId, revoke_only_access_token: false }),
    revokeToken: accessToken => revoke({ access_token: accessToken, revoke_only_access_token: true }),
  }
}
