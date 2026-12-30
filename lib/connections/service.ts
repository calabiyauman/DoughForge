import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { retainedUntil } from '@/lib/assistant/state'
import { assertMembershipAction, roleAllows, type WorkspaceAction } from '@/lib/workspace/authorization'
import { WorkspaceAuthError, WorkspaceError, WorkspaceKillSwitchError, WorkspaceNotFoundError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { killSwitchMessage } from '@/lib/workspace/killSwitch'
import { resolveMembership } from '@/lib/workspace/service'
import type { WorkspaceStore } from '@/lib/workspace/store'
import type { Membership, WorkspaceActor } from '@/lib/workspace/types'
import type { SocialStore } from '@/lib/social/store'
import { isFacebook, type Facebook, type Meta, type MetaId } from './meta'
import { isMeta, reconnectBy, reconnectOf, type Reconnect } from './reconnect'
import type { Square } from './square'
import { connectionKey, type ConnectionStore } from './store'
import {
  ProviderError, providerName,
  type ConnectionAction, type ConnectionAudit, type ConnectionEnvironment, type ConnectionRecord, type OAuthProvider, type PageChoice, type ProviderId, type SavedDetails, type SelectedPage, type TokenGrant,
} from './types'
import type { TokenVault } from './vault'

const MINUTE = 60_000
const DAY = 1440 * MINUTE
const STATE_LIFETIME = 10 * MINUTE
const CONFIRM_LIFETIME = 30 * MINUTE
const LOCK_LIFETIME = 30_000
// The job runs once a day, so six days keeps every renewal within Square's seven.
export const RENEW_AFTER = 6 * DAY

export interface Connections {
  store: ConnectionStore
  vault: TokenVault | null
  // Null unless the provider is implemented and fully configured.
  providers: { square: Square | null; facebook?: Meta | null; instagram?: Meta | null }
  // Kill switch. Stops connecting, syncing and renewing. Disconnecting always works.
  paused: boolean
  // Facebook posts and messages, removed with the Facebook connection.
  social?: SocialStore
}

export interface SignedIn {
  actor: WorkspaceActor
  sessionId: string
}

export type CallbackResult = 'confirm' | 'cancelled' | 'expired' | 'failed' | 'in-use'

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

export async function requireConnectionRole(
  store: WorkspaceStore, actor: WorkspaceActor | null, bakeryId: string | undefined, action: WorkspaceAction,
): Promise<Membership> {
  if (!actor) throw new WorkspaceAuthError()
  const membership = await resolveMembership(store, actor.userId, bakeryId)
  return assertMembershipAction(membership, membership?.bakeryId ?? '', action)
}

function available(connections: Connections, provider: ProviderId) {
  if (connections.paused) throw new WorkspaceKillSwitchError(killSwitchMessage('connections'), 'connections')
  const service = connections.providers[provider]
  if (!service || !connections.vault) {
    throw new WorkspaceError(503, 'connection_unavailable', `${providerName(provider)} connections aren’t available yet.`)
  }
  return { service, vault: connections.vault }
}

function auditEntry(record: ConnectionRecord, action: ConnectionAction, userId: string | null): ConnectionAudit {
  const now = new Date()
  const { bakeryId, provider, environment, accountId } = record
  return {
    _id: randomUUID(), bakeryId, provider, environment, accountId, action, userId,
    outcome: 'started', detail: {}, createdAt: now, updatedAt: now, expiresAt: retainedUntil(now),
  }
}

// The entry is saved before the work starts, so a crash still leaves a trace.
export async function audited<T>(
  { store }: Connections, record: ConnectionRecord, action: ConnectionAction, userId: string | null,
  work: () => Promise<{ value: T; detail?: ConnectionAudit['detail'] }>,
): Promise<T> {
  const entry = auditEntry(record, action, userId)
  await store.openAudit(entry)
  try {
    const { value, detail = {} } = await work()
    await store.closeAudit(entry, 'done', detail)
    return value
  } catch (error) {
    await store.closeAudit(entry, 'failed', {})
    throw error
  }
}

// ---- Connecting ----

export async function startConnection(
  workspace: WorkspaceStore, connections: Connections, { actor, sessionId }: SignedIn,
  provider: ProviderId, input: { bakeryId?: string; consent: boolean },
): Promise<string> {
  const membership = await requireConnectionRole(workspace, actor, input.bakeryId, 'manage-connections')
  const { service } = available(connections, provider)
  if (!input.consent) throw new WorkspaceValidationError(['Confirm what DoughForge may read and store before connecting.'])
  const state = randomBytes(32).toString('base64url')
  await connections.store.saveState({
    _id: sha256(state), bakeryId: membership.bakeryId, userId: actor.userId, membershipId: membership.id, sessionHash: sha256(sessionId),
    provider, environment: service.environment, redirectUri: service.redirectUri, expiresAt: new Date(Date.now() + STATE_LIFETIME),
  })
  return service.authorizeUrl(state)
}

// Checks who signed in and what they allowed. If anything is wrong, the new access is given back.
async function readAccount(service: OAuthProvider, grant: TokenGrant) {
  const ignore = (error: unknown) => {
    if (!(error instanceof ProviderError)) throw error
    return null
  }
  try {
    const account = await service.account(grant.accessToken)
    if (account.id !== grant.accountId || !account.name.trim()) throw new ProviderError('unexpected', 'account')
    // Square describes this check only for production. Without an answer, what we asked for is recorded.
    const scopes = grant.scopes ?? await service.grantedScopes(grant.accessToken).catch(ignore) ?? [...service.scopes]
    if (!service.scopes.every(scope => scopes.includes(scope))) throw new ProviderError('rejected', 'permissions')
    return { account, scopes }
  } catch (error) {
    await service.revokeToken(grant.accessToken).catch(ignore)
    throw error
  }
}

export async function finishConnection(
  workspace: WorkspaceStore, connections: Connections, { actor, sessionId }: SignedIn,
  provider: ProviderId, reply: { state: string; code: string; error: string },
): Promise<CallbackResult> {
  const { service, vault } = available(connections, provider)
  const state = await connections.store.takeState(sha256(reply.state))
  if (!state || state.expiresAt.getTime() <= Date.now() || state.provider !== provider || state.userId !== actor.userId
    || state.sessionHash !== sha256(sessionId) || state.environment !== service.environment || state.redirectUri !== service.redirectUri) return 'expired'
  // The role can change while the owner is away at the provider.
  const membership = await requireConnectionRole(workspace, actor, state.bakeryId, 'manage-connections')
  if (membership.id !== state.membershipId) return 'expired'
  if (reply.error === 'access_denied') return 'cancelled'
  if (reply.error || !reply.code) return 'failed'

  const { bakeryId } = state
  const now = new Date()
  let record: ConnectionRecord
  try {
    const grant = await service.exchange(reply.code)
    const { account, scopes } = await readAccount(service, grant)
    const identity = { bakeryId, provider, environment: service.environment, connectionId: randomUUID() }
    const facebook = provider === 'facebook' ? connections.providers.facebook : null
    const pages = isFacebook(facebook) ? (await facebook.managedPages(grant.accessToken)).map(({ id, name, picture }) => ({ id, name, picture })) : null
    record = {
      ...(pages && { pages }),
      _id: connectionKey(bakeryId, provider, 'pending'), ...identity,
      accountId: account.id, accountName: account.name.trim().slice(0, 200), scopes, status: 'pending',
      tokens: vault.seal(identity, grant), expiresAt: grant.expiresAt, refreshedAt: now, connectedBy: actor.userId,
      createdAt: now, updatedAt: now, lockId: '', lockedUntil: new Date(0), locations: [], lastSync: null,
      purgeAt: new Date(now.getTime() + 2 * DAY),
    }
  } catch (error) {
    if (!(error instanceof ProviderError)) throw error
    console.error(`${providerName(provider)} sign-in did not finish:`, error.message)
    return 'failed'
  }
  const earlier = await connections.store.get(bakeryId, provider, 'pending')
  if (earlier && earlier.accountId !== record.accountId) await endAccess(connections, earlier)
  await connections.store.put(record)
  const owner = await connections.store.accountOwner(record)
  if (owner && owner !== bakeryId) {
    await endAccess(connections, record)
    await connections.store.remove(record)
    return 'in-use'
  }
  return 'confirm'
}

// After Facebook Login, hold the Pages this person manages until they pick one.
export async function holdPendingFacebook(
  workspace: WorkspaceStore, connections: Connections, actor: WorkspaceActor,
  input: { bakeryId: string; grant: TokenGrant; accountName: string; scopes: string[]; pages: PageChoice[] },
): Promise<CallbackResult> {
  const membership = await requireConnectionRole(workspace, actor, input.bakeryId, 'manage-connections')
  const { service, vault } = available(connections, 'facebook')
  if (!service.scopes.every(scope => input.scopes.includes(scope))) return 'failed'
  const now = new Date()
  const identity = { bakeryId: membership.bakeryId, provider: 'facebook' as const, environment: service.environment, connectionId: randomUUID() }
  const record: ConnectionRecord = {
    pages: input.pages,
    _id: connectionKey(membership.bakeryId, 'facebook', 'pending'), ...identity,
    accountId: input.grant.accountId, accountName: input.accountName.trim().slice(0, 200) || 'Facebook', scopes: input.scopes, status: 'pending',
    tokens: vault.seal(identity, input.grant), expiresAt: input.grant.expiresAt, refreshedAt: now, connectedBy: actor.userId,
    createdAt: now, updatedAt: now, lockId: '', lockedUntil: new Date(0), locations: [], lastSync: null,
    purgeAt: new Date(now.getTime() + 2 * DAY),
  }
  const earlier = await connections.store.get(membership.bakeryId, 'facebook', 'pending')
  if (earlier && earlier.accountId !== record.accountId) await endAccess(connections, earlier)
  await connections.store.put(record)
  const owner = await connections.store.accountOwner(record)
  if (owner && owner !== membership.bakeryId) {
    await endAccess(connections, record)
    await connections.store.remove(record)
    return 'in-use'
  }
  return 'confirm'
}

export function openFacebookLoginGrant(connections: Connections, userId: string, grantId: string, tokens: ConnectionRecord['tokens']) {
  return connections.vault?.open(facebookLoginGrantsOwner(userId, grantId), tokens) ?? null
}

function facebookLoginGrantsOwner(userId: string, grantId: string) {
  return { bakeryId: `login:${userId}`, provider: 'facebook' as const, environment: 'production' as const, connectionId: grantId }
}

async function waiting(connections: Connections, provider: ProviderId, bakeryId: string, actor: WorkspaceActor, connectionId: string) {
  const record = await connections.store.get(bakeryId, provider, 'pending')
  if (!record || record.connectionId !== connectionId || record.connectedBy !== actor.userId || isAbandoned(record)) {
    throw new WorkspaceError(409, 'connection_expired', 'This connection is no longer waiting for you. Start again.')
  }
  return record
}

function isAbandoned(record: ConnectionRecord): boolean {
  return Date.now() - record.createdAt.getTime() >= CONFIRM_LIFETIME
}

const pageClaim = (record: ConnectionRecord, pageId: string) => ({ provider: 'facebook' as const, environment: record.environment, accountId: `page:${pageId}` })
// Binds the Page token to this connection and this Page.
const pageOwner = (record: ConnectionRecord, pageId: string) => ({ ...record, connectionId: `${record.connectionId}:page:${pageId}` })

// Checks again with Facebook that this person manages the Page they picked.
async function choosePage(connections: Connections, facebook: Facebook, pending: ConnectionRecord, pageId: string) {
  if (!pageId || !pending.pages?.some(page => page.id === pageId)) throw new WorkspaceValidationError(['Choose one of the Facebook Pages you manage.'])
  const vault = connections.vault
  const tokens = vault?.open(pending, pending.tokens)
  if (!vault || !tokens) throw new WorkspaceError(409, 'connection_expired', 'This connection is no longer waiting for you. Start again.')
  try {
    const found = (await facebook.managedPages(tokens.accessToken)).find(page => page.id === pageId)
    if (!found) throw new WorkspaceValidationError(['Facebook no longer lists this Page as one you manage. Choose another Page.'])
    const has = (scope: string) => pending.scopes.includes(scope)
    const instagram = has('instagram_basic') && has('instagram_manage_messages')
      ? await facebook.linkedInstagram(found.id, found.token).catch(() => null) : null
    const page: SelectedPage = {
      id: found.id, name: found.name, picture: found.picture, instagramId: instagram?.id ?? '', instagramName: instagram?.name ?? '', messaging: false,
      tokens: vault.seal(pageOwner(pending, found.id), { accessToken: found.token, refreshToken: found.token }),
    }
    return { page, token: found.token, canMessage: has('pages_messaging') && has('pages_manage_metadata') }
  } catch (error) {
    if (!(error instanceof ProviderError)) throw error
    if (error.kind === 'rejected') throw new WorkspaceError(409, 'connection_expired', 'Facebook ended this sign-in. Start again.')
    throw tryLater('facebook')
  }
}

// Stops messages from a Page and forgets what was kept about it.
async function releasePage(connections: Connections, record: ConnectionRecord, unsubscribe: boolean) {
  const { page } = record
  if (!page) return
  const facebook = connections.providers.facebook
  if (unsubscribe && isFacebook(facebook)) {
    const tokens = connections.vault?.open(pageOwner(record, page.id), page.tokens)
    if (tokens) await facebook.unsubscribe(page.id, tokens.accessToken).catch(() => undefined)
  }
  await connections.store.releaseAccount(pageClaim(record, page.id), record.bakeryId)
}

export async function confirmConnection(
  workspace: WorkspaceStore, connections: Connections, actor: WorkspaceActor, provider: ProviderId, input: { bakeryId?: string; connectionId: string; pageId?: string },
): Promise<{ previousRevoked: boolean; inboxFailed?: boolean }> {
  const { bakeryId } = await requireConnectionRole(workspace, actor, input.bakeryId, 'manage-connections')
  available(connections, provider)
  const { store } = connections
  const pending = await waiting(connections, provider, bakeryId, actor, input.connectionId)
  const facebook = provider === 'facebook' && isFacebook(connections.providers.facebook) ? connections.providers.facebook : null
  const chosen = facebook ? await choosePage(connections, facebook, pending, input.pageId ?? '') : null
  return audited(connections, pending, 'connect', actor.userId, async () => {
    if (chosen && !await store.claimAccount(pageClaim(pending, chosen.page.id), bakeryId)) {
      throw new WorkspaceError(409, 'account_in_use', 'This Facebook Page is already connected to another bakery in DoughForge. Disconnect it there first.')
    }
    if (!await store.claimAccount(pending, bakeryId)) {
      if (chosen && (await store.get(bakeryId, provider, 'live'))?.page?.id !== chosen.page.id) await store.releaseAccount(pageClaim(pending, chosen.page.id), bakeryId)
      await endAccess(connections, pending)
      await store.remove(pending)
      throw new WorkspaceError(409, 'account_in_use', `This ${providerName(provider)} account is already connected to another bakery in DoughForge. Disconnect it there first.`)
    }
    const previous = await store.get(bakeryId, provider, 'live')
    // Removing decides who wins if the button is pressed twice.
    if (!await store.remove(pending)) throw new WorkspaceError(409, 'connection_expired', 'This connection was already handled.')
    const { purgeAt: _purgeAt, pages: _pages, ...rest } = pending
    const sameAccount = previous?.accountId === pending.accountId && previous.environment === pending.environment
    const samePage = !chosen || previous?.page?.id === chosen.page.id
    if (previous && chosen && !samePage) {
      await releasePage(connections, previous, true)
      await connections.social?.clear(bakeryId)
    }
    let inboxFailed = false
    if (facebook && chosen?.canMessage) {
      try {
        await facebook.subscribe(chosen.page.id, chosen.token)
        chosen.page.messaging = true
      } catch {
        chosen.page.messaging = false
        inboxFailed = true
      }
    } else if (facebook && chosen && samePage && previous?.page?.messaging) {
      await facebook.unsubscribe(chosen.page.id, chosen.token).catch(() => undefined)
    }
    await store.put({
      ...rest, _id: connectionKey(bakeryId, provider, 'live'), status: 'active', updatedAt: new Date(),
      ...(chosen && { page: chosen.page, accountName: chosen.page.name }),
      locations: sameAccount ? previous.locations : [], lastSync: sameAccount ? previous.lastSync : null,
      ...(sameAccount && samePage && previous.details && { details: previous.details }),
    })
    let previousRevoked = true
    if (previous && !sameAccount) {
      previousRevoked = await endAccess(connections, previous)
      await store.releaseAccount(previous, bakeryId)
    }
    return { value: { previousRevoked, ...(inboxFailed && { inboxFailed: true }) }, detail: { revoked: previousRevoked } }
  })
}

export async function cancelConnection(
  workspace: WorkspaceStore, connections: Connections, actor: WorkspaceActor, provider: ProviderId, input: { bakeryId?: string; connectionId: string },
): Promise<{ revoked: boolean }> {
  const { bakeryId } = await requireConnectionRole(workspace, actor, input.bakeryId, 'manage-connections')
  const pending = await waiting(connections, provider, bakeryId, actor, input.connectionId)
  return audited(connections, pending, 'cancel', actor.userId, async () => {
    const revoked = await endAccess(connections, pending)
    await connections.store.remove(pending)
    return { value: { revoked }, detail: { revoked } }
  })
}

// ---- Disconnecting ----

// Asks the provider to end access. An unconfirmed attempt, or an account another bakery
// uses, only loses its own access token: ending the whole authorization would also
// break the connection that is working.
async function endAccess({ store, vault, providers }: Connections, record: ConnectionRecord): Promise<boolean> {
  const service: OAuthProvider | null | undefined = providers[record.provider]
  if (!service || service.environment !== record.environment) return false
  const owner = await store.accountOwner(record)
  try {
    if (owner && (owner !== record.bakeryId || record.status === 'pending')) {
      const tokens = vault?.open(record, record.tokens)
      if (!tokens) return false
      await service.revokeToken(tokens.accessToken)
    } else {
      await service.revokeAccount(record.accountId)
    }
    return true
  } catch (error) {
    if (error instanceof ProviderError) return false
    throw error
  }
}

async function closeConnections(connections: Connections, bakeryId: string, userId: string, only?: ProviderId): Promise<ConnectionRecord[]> {
  const { store } = connections
  const records = (await store.list(bakeryId)).filter(record => !only || record.provider === only)
  const live = records.filter(record => record.status !== 'pending')
  const notRevoked: ConnectionRecord[] = []
  for (const record of [...live, ...records.filter(entry => entry.status === 'pending')]) {
    await audited(connections, record, 'disconnect', userId, async () => {
      // Stops syncs and any renewal in progress. If the rest is interrupted, it can be repeated.
      if (record.status !== 'pending') await store.update(record, { status: 'disconnecting', lockId: '', lockedUntil: new Date(0) })
      const covered = record.status === 'pending' && live.some(entry => entry.provider === record.provider && entry.accountId === record.accountId && entry.environment === record.environment)
      if (record.status !== 'pending') await releasePage(connections, record, true)
      const revoked = covered || await endAccess(connections, record)
      if (!revoked) notRevoked.push(record)
      if (record.status !== 'pending') await store.releaseAccount(record, bakeryId)
      await store.remove(record)
      if (record.provider === 'facebook' && record.status !== 'pending') await connections.social?.clear(bakeryId)
      return { value: undefined, detail: { revoked } }
    })
  }
  return notRevoked
}

export async function disconnect(
  workspace: WorkspaceStore, connections: Connections, actor: WorkspaceActor, provider: ProviderId, input: { bakeryId?: string },
): Promise<{ revoked: boolean }> {
  const { bakeryId } = await requireConnectionRole(workspace, actor, input.bakeryId, 'manage-connections')
  if (!await connections.store.get(bakeryId, provider, 'live')) throw new WorkspaceNotFoundError(`${providerName(provider)} is already disconnected.`)
  return { revoked: !(await closeConnections(connections, bakeryId, actor.userId, provider)).length }
}

// For deleting or replacing a bakery. The caller has already checked the owner and the confirmation.
// Returns the services that did not confirm access has ended.
export async function closeBakeryConnections(connections: Connections, bakeryId: string, userId: string): Promise<string[]> {
  return [...new Set((await closeConnections(connections, bakeryId, userId)).map(record => providerName(record.provider)))]
}

// Meta asks for this when someone removes DoughForge from their Facebook or Instagram settings.
// The caller has already checked Meta’s signature.
export async function removeMetaAccount(connections: Connections, provider: MetaId, accountId: string): Promise<number> {
  const { store } = connections
  const records = await store.forAccount(provider, accountId)
  for (const record of records) {
    await audited(connections, record, 'disconnect', null, async () => {
      await releasePage(connections, record, true)
      await store.releaseAccount(record, record.bakeryId)
      await store.remove(record)
      if (provider === 'facebook' && record.status !== 'pending') await connections.social?.clear(record.bakeryId)
      return { value: undefined, detail: { revoked: true } }
    })
  }
  await store.forgetAccount(provider, accountId)
  return records.length
}

// Facebook and Instagram are reconnected by the owner every 60 days.
function ranOut(record: ConnectionRecord): boolean {
  return isMeta(record.provider) && reconnectBy(record).getTime() <= Date.now()
}

// ---- Using a connection ----

function needsReconnecting(provider: ProviderId) {
  return new WorkspaceError(409, 'connection_needs_reconnecting', `${providerName(provider)} needs to be reconnected by the bakery owner.`)
}

export function tryLater(provider: ProviderId) {
  return new WorkspaceError(503, 'connection_unanswered', `${providerName(provider)} didn’t answer. Try again in a few minutes.`)
}

export type RenewResult = 'renewed' | 'busy' | 'rejected' | 'unavailable'

export async function renewConnection(connections: Connections, record: ConnectionRecord, userId: string | null = null): Promise<RenewResult> {
  const { service, vault } = available(connections, record.provider)
  if (service.environment !== record.environment) return 'unavailable'
  const { store } = connections
  const lockId = randomUUID()
  const now = new Date()
  if (!await store.lock(record, lockId, now, new Date(now.getTime() + LOCK_LIFETIME))) return 'busy'
  const unlocked = { lockId: '', lockedUntil: new Date(0) }
  try {
    const tokens = vault.open(record, record.tokens)
    if (!tokens) throw new ProviderError('rejected')
    const grant = await service.refresh(tokens.refreshToken)
    if (grant.accountId !== record.accountId) throw new ProviderError('rejected')
    const expiresAt = isMeta(record.provider) ? reconnectBy({ createdAt: record.createdAt, expiresAt: grant.expiresAt }) : grant.expiresAt
    const saved = await store.update(record, {
      tokens: vault.seal(record, grant), expiresAt, refreshedAt: now, status: 'active', ...unlocked,
    }, lockId)
    return saved ? 'renewed' : 'busy'
  } catch (error) {
    if (!(error instanceof ProviderError)) throw error
    // Only a refusal ends the connection. In an outage the current access usually has weeks left.
    if (error.kind !== 'rejected') {
      await store.update(record, unlocked, lockId)
      return 'unavailable'
    }
    if (record.status === 'needs-reconnecting') await store.update(record, unlocked, lockId)
    else await audited(connections, record, 'renew', userId, async () => {
      await store.update(record, { status: 'needs-reconnecting', ...unlocked }, lockId)
      throw error
    }).catch(failure => { if (failure !== error) throw failure })
    return 'rejected'
  }
}

export async function liveConnection(connections: Connections, bakeryId: string, provider: ProviderId): Promise<ConnectionRecord> {
  const { service } = available(connections, provider)
  const record = await connections.store.get(bakeryId, provider, 'live')
  if (!record || record.status === 'disconnecting') throw new WorkspaceNotFoundError(`${providerName(provider)} isn’t connected.`)
  // Tokens from one environment are never sent to the other.
  if (record.status !== 'active' || record.environment !== service.environment || ranOut(record)) throw needsReconnecting(provider)
  return record
}

// Renews on use, then runs the work with a current access token. The token goes no further than `work`.
export async function withAccess<T>(connections: Connections, record: ConnectionRecord, userId: string, work: (accessToken: string) => Promise<T>): Promise<T> {
  const { vault } = available(connections, record.provider)
  const usable = (entry: ConnectionRecord) => entry.expiresAt.getTime() - Date.now() > MINUTE
  let current = record
  if (Date.now() - current.refreshedAt.getTime() >= RENEW_AFTER || !usable(current)) {
    await renewConnection(connections, current, userId)
    current = await liveConnection(connections, record.bakeryId, record.provider)
    if (current.connectionId !== record.connectionId) throw needsReconnecting(record.provider)
    if (!usable(current)) throw tryLater(record.provider)
  }
  const tokens = vault.open(current, current.tokens)
  try {
    if (!tokens) throw new ProviderError('rejected')
    return await work(tokens.accessToken)
  } catch (error) {
    if (!(error instanceof ProviderError)) throw error
    const name = providerName(record.provider)
    switch (error.kind) {
      case 'unavailable': throw tryLater(record.provider)
      case 'limited': throw new WorkspaceError(503, 'connection_busy', `${name} is limiting how often we can ask. Wait a minute, then try again.`)
      case 'unexpected':
        console.error(`${name} request failed:`, error.message)
        throw new WorkspaceError(502, 'connection_unexpected', `${name} sent something we don’t recognise${error.part && ` (${error.part})`}, so we stopped. Nothing was imported.`)
      case 'rejected':
        await connections.store.update(current, { status: 'needs-reconnecting' })
        throw needsReconnecting(record.provider)
      default: {
        const exhaustive: never = error.kind
        return exhaustive
      }
    }
  }
}

export interface PageAccess {
  facebook: Facebook
  page: SelectedPage
  token: string
  record: ConnectionRecord
}

const PAGE_PROBLEMS: Record<string, string> = {
  window: 'More than 24 hours have passed since this customer last wrote, so Facebook won’t deliver a reply.',
  person: 'This customer can’t receive messages right now.',
  permission: 'Facebook didn’t allow this. Reconnect Facebook and allow every permission, or check your role on the Page.',
  missing: 'Facebook can’t find this anymore. It may have been deleted on Facebook.',
}

// Runs work on the one Facebook Page the owner picked. The Page token goes no further than `work`.
export async function withPage<T>(connections: Connections, bakeryId: string, userId: string, work: (access: PageAccess) => Promise<T>, expectedPageId?: string): Promise<T> {
  const record = await liveConnection(connections, bakeryId, 'facebook')
  const facebook = connections.providers.facebook
  const { page } = record
  if (!isFacebook(facebook) || !page) throw new WorkspaceError(409, 'connection_needs_reconnecting', 'Reconnect Facebook and choose the Page DoughForge should use.')
  if (expectedPageId !== undefined && expectedPageId !== page.id) throw new WorkspaceError(409, 'page_changed', 'The connected Facebook Page changed. Refresh the page and review this again.')
  return withAccess(connections, record, userId, async () => {
    const tokens = connections.vault?.open(pageOwner(record, page.id), page.tokens)
    if (!tokens) throw new ProviderError('rejected')
    try {
      return await work({ facebook, page, token: tokens.accessToken, record })
    } catch (error) {
      if (error instanceof ProviderError && error.kind === 'unexpected') {
        throw new WorkspaceError(502, 'facebook_refused', PAGE_PROBLEMS[error.part] ?? 'Facebook couldn’t complete this. Check your Page on Facebook before trying again.')
      }
      throw error
    }
  })
}

// ---- Scheduled renewal ----

export async function renewDueConnections(connections: Connections, budgetMs = 40_000) {
  const result = { renewed: 0, needsReconnecting: 0, failed: 0, remaining: 0, abandonedRemoved: 0 }
  if (connections.paused || !connections.vault) return { available: false, ...result }
  const started = Date.now()
  const { store } = connections
  for (const record of await store.abandoned(new Date(started - CONFIRM_LIFETIME))) {
    if (Date.now() - started > budgetMs) break
    // Keep it for another try if access could not be ended. MongoDB removes it after two days.
    // Instagram never confirms, so its unused access is simply dropped.
    if ((await endAccess(connections, record) || record.provider === 'instagram') && await store.remove(record)) result.abandonedRemoved += 1
  }
  for (const record of await store.due(new Date(started - RENEW_AFTER), new Date(started))) {
    if (Date.now() - started > budgetMs || !connections.providers[record.provider]) { result.remaining += 1; continue }
    const outcome = await renewConnection(connections, record)
    switch (outcome) {
      case 'renewed': result.renewed += 1; break
      case 'rejected': result.needsReconnecting += 1; break
      case 'busy':
      case 'unavailable': result.failed += 1; break
      default: {
        const exhaustive: never = outcome
        return exhaustive
      }
    }
  }
  return { available: true, ...result }
}

// ---- What each role may see ----

export type ConnectionState = 'unavailable' | 'paused' | 'not-connected' | 'confirm' | 'connected' | 'needs-reconnecting' | 'disconnecting'

export interface ConnectionView {
  bakeryId: string
  state: ConnectionState
  canManage: boolean
  canSync: boolean
  // Everyone sees this, so nobody mistakes Square's test sales for real ones.
  environment: ConnectionEnvironment | null
  // Owner only, from here down.
  hasRecord: boolean
  accountName: string | null
  pending: { connectionId: string; accountName: string; pages?: PageChoice[] } | null
  // Owners and managers.
  lastSync: { at: string; from: string; to: string; added: number } | null
  // Facebook and Instagram, for owners and managers.
  reconnect?: Reconnect
  details?: { at: string; profiles: SavedDetails['profiles'] }
  page?: PageView
}

export type PageView = Omit<SelectedPage, 'tokens'>

export function pageView({ id, name, picture, instagramId, instagramName, messaging }: SelectedPage): PageView {
  return { id, name, picture, instagramId, instagramName, messaging }
}

export async function viewConnection(
  workspace: WorkspaceStore, connections: Connections, actor: WorkspaceActor | null, provider: ProviderId, bakeryId?: string,
): Promise<ConnectionView> {
  const membership = await requireConnectionRole(workspace, actor, bakeryId, 'read-connections')
  const canManage = roleAllows(membership.role, 'manage-connections')
  const canSync = roleAllows(membership.role, 'sync-connections')
  const service = connections.providers[provider]
  const [live, waitingRecord] = await Promise.all([
    connections.store.get(membership.bakeryId, provider, 'live'),
    canManage ? connections.store.get(membership.bakeryId, provider, 'pending') : null,
  ])
  const pending = waitingRecord && waitingRecord.connectedBy === actor?.userId && !isAbandoned(waitingRecord) ? waitingRecord : null

  function state(): ConnectionState {
    if (connections.paused) return 'paused'
    if (!service || !connections.vault) return 'unavailable'
    if (pending) return 'confirm'
    if (!live) return 'not-connected'
    if (live.status === 'disconnecting') return 'disconnecting'
    if (provider === 'facebook' && isFacebook(connections.providers.facebook) && !live.page) return 'needs-reconnecting'
    return live.status === 'active' && live.environment === service.environment && !ranOut(live) ? 'connected' : 'needs-reconnecting'
  }

  return {
    bakeryId: membership.bakeryId, state: state(), canManage, canSync, environment: service?.environment ?? null,
    hasRecord: canManage && !!live,
    accountName: canManage ? live?.accountName ?? null : null,
    pending: pending && { connectionId: pending.connectionId, accountName: pending.accountName, ...(pending.pages && { pages: pending.pages }) },
    ...(canSync && live?.page && live.status !== 'disconnecting' && { page: pageView(live.page) }),
    lastSync: canSync && live?.lastSync ? { ...live.lastSync, at: live.lastSync.at.toISOString() } : null,
    ...(canSync && live && isMeta(provider) && live.status !== 'disconnecting' && {
      reconnect: reconnectOf(live),
      ...(live.details && { details: { at: live.details.at.toISOString(), profiles: live.details.profiles } }),
    }),
  }
}
