import type { SealedTokens, Tokens } from './vault'

export type ProviderId = 'square' | 'facebook' | 'instagram'
export type ConnectionEnvironment = 'sandbox' | 'production'
export type ConnectionStatus = 'pending' | 'active' | 'needs-reconnecting' | 'disconnecting'

export function providerName(provider: ProviderId): string {
  switch (provider) {
    case 'square': return 'Square'
    case 'facebook': return 'Facebook'
    case 'instagram': return 'Instagram'
    default: {
      const exhaustive: never = provider
      return exhaustive
    }
  }
}

export interface LocationChoice {
  externalId: string
  // The DoughForge location this one belongs to.
  locationId: string
}

// Business details read from Facebook or Instagram, cleaned the same way as an import.
export interface SavedDetails {
  at: Date
  profiles: { name: string; found: { key: string; value: string; source: string; from?: string; unsure?: boolean }[] }[]
}

export interface PageChoice {
  id: string
  name: string
  // A Facebook picture address, or '' when there is none.
  picture: string
}

// The one Facebook Page the owner picked.
export interface SelectedPage extends PageChoice {
  instagramId: string
  instagramName: string
  // True once Facebook agreed to send this Page’s messages here.
  messaging: boolean
  tokens: SealedTokens
  // Set after earlier Messenger and Instagram conversations have been copied into the inbox.
  historyAt?: Date
  // Graph `after` cursors for the next page of 25 conversations. Empty means that channel has no further page.
  history?: { messenger: string; instagram: string }
}

export interface ConnectionRecord {
  // One live record and one waiting for confirmation per bakery and provider.
  _id: string
  // New for every authorization. The encrypted tokens are bound to it.
  connectionId: string
  bakeryId: string
  provider: ProviderId
  environment: ConnectionEnvironment
  accountId: string
  accountName: string
  scopes: string[]
  status: ConnectionStatus
  tokens: SealedTokens
  expiresAt: Date
  refreshedAt: Date
  connectedBy: string
  createdAt: Date
  updatedAt: Date
  lockId: string
  lockedUntil: Date
  locations: LocationChoice[]
  lastSync: { at: Date; from: string; to: string; added: number } | null
  // Facebook and Instagram only. Kept after access runs out, until the connection is removed.
  details?: SavedDetails
  // Facebook only. The Pages to choose from while waiting, then the one chosen.
  pages?: PageChoice[]
  page?: SelectedPage
  // Only on unconfirmed connections. MongoDB removes them if nothing else has.
  purgeAt?: Date
}

export interface AuthorizationState {
  // SHA-256 of the value sent to the provider. The value itself is never stored.
  _id: string
  bakeryId: string
  userId: string
  membershipId: string
  sessionHash: string
  provider: ProviderId
  environment: ConnectionEnvironment
  redirectUri: string
  expiresAt: Date
}

export type ConnectionAction = 'connect' | 'cancel' | 'disconnect' | 'sync' | 'renew'

export interface ConnectionAudit {
  _id: string
  bakeryId: string
  provider: ProviderId
  environment: ConnectionEnvironment
  accountId: string
  action: ConnectionAction
  // Null when the scheduled renewal did it.
  userId: string | null
  outcome: 'started' | 'done' | 'failed'
  detail: { revoked?: boolean; from?: string; to?: string; added?: number; skipped?: number }
  createdAt: Date
  updatedAt: Date
  expiresAt: Date
}

export interface TokenGrant extends Tokens {
  accountId: string
  expiresAt: Date
  // When the provider says what was granted only while exchanging the code.
  scopes?: string[]
}

export interface OAuthProvider {
  environment: ConnectionEnvironment
  scopes: readonly string[]
  // Asked for as well, but the owner may leave these out.
  optionalScopes?: readonly string[]
  redirectUri: string
  authorizeUrl(state: string): string
  exchange(code: string): Promise<TokenGrant>
  refresh(refreshToken: string): Promise<TokenGrant>
  account(accessToken: string): Promise<{ id: string; name: string }>
  grantedScopes(accessToken: string): Promise<string[]>
  // Ends the account's whole authorization, including tokens held for another attempt.
  revokeAccount(accountId: string): Promise<void>
  // Ends one access token and leaves the rest of the account's authorization working.
  revokeToken(accessToken: string): Promise<void>
}

export type ProviderErrorKind = 'rejected' | 'unavailable' | 'limited' | 'unexpected'

function describe(kind: ProviderErrorKind): string {
  switch (kind) {
    case 'rejected': return 'refused the request'
    case 'unavailable': return 'did not answer'
    case 'limited': return 'asked us to slow down'
    case 'unexpected': return 'sent a reply we do not recognise'
    default: {
      const exhaustive: never = kind
      return exhaustive
    }
  }
}

// Carries no provider text, request or token, so it is safe wherever it ends up.
// `part` is a fixed name from our own code, such as "order line quantity".
export class ProviderError extends Error {
  constructor(readonly kind: ProviderErrorKind, readonly part = '') {
    super(`The connected service ${describe(kind)}${part && ` (${part})`}.`)
    this.name = 'ProviderError'
  }
}
