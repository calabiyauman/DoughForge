import { FACEBOOK_SCOPES, isFacebook } from '@/lib/connections/meta'
import { bakeryConnections } from '@/lib/connections/server'
import { holdPendingFacebook, openFacebookLoginGrant, type SignedIn } from '@/lib/connections/service'
import { ProviderError } from '@/lib/connections/types'
import { roleAllows } from '@/lib/workspace/authorization'
import { getMongoDb } from '@/lib/workspace/mongo'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { facebookLoginGrants } from './grants'

export type FacebookContinue = 'picker' | 'later' | 'in-use' | 'skipped'

async function bakeryOf(userId: string) {
  const store = await getMongoWorkspaceStore()
  const [membership] = await store.findMembershipsByUser(userId)
  const bakery = membership && await store.getBakery(membership.bakeryId)
  return { store, membership, bakery }
}

async function holdFromToken(signedIn: SignedIn, accessToken: string): Promise<FacebookContinue> {
  const connections = await bakeryConnections()
  const facebook = connections.providers.facebook
  if (!isFacebook(facebook) || !connections.vault || connections.paused) return 'skipped'
  try {
    const grant = await facebook.fromAccessToken(accessToken)
    const account = await facebook.account(grant.accessToken)
    if (account.id !== grant.accountId) return 'skipped'
    const scopes = await facebook.grantedScopes(grant.accessToken)
    if (!FACEBOOK_SCOPES.every(scope => scopes.includes(scope))) return 'skipped'
    const pages = (await facebook.managedPages(grant.accessToken)).map(({ id, name, picture }) => ({ id, name, picture }))
    const { store, membership, bakery } = await bakeryOf(signedIn.actor.userId)
    if (!bakery?.onboardingComplete || !membership || !roleAllows(membership.role, 'manage-connections')) {
      await facebookLoginGrants(await getMongoDb()).save(signedIn.actor.userId, connections.vault, {
        accountId: grant.accountId, accountName: account.name, scopes, pages, tokens: grant, expiresAt: grant.expiresAt,
      })
      return bakery?.onboardingComplete ? 'skipped' : 'later'
    }
    const live = await connections.store.get(bakery.id, 'facebook', 'live')
    if (live?.page && live.status === 'active') return 'skipped'
    const held = await holdPendingFacebook(store, connections, signedIn.actor, {
      bakeryId: bakery.id, grant, accountName: account.name, scopes, pages,
    })
    switch (held) {
      case 'confirm': return 'picker'
      case 'in-use': return 'in-use'
      case 'cancelled':
      case 'expired':
      case 'failed': return 'skipped'
      default: {
        const exhaustive: never = held
        return exhaustive
      }
    }
  } catch (error) {
    if (!(error instanceof ProviderError)) throw error
    return 'skipped'
  }
}

export async function continueFacebookLogin(signedIn: SignedIn, accessToken: string | null): Promise<FacebookContinue> {
  if (!accessToken) return promoteFacebookGrant(signedIn)
  return holdFromToken(signedIn, accessToken)
}

// The first moment a bakery exists, turn a held Facebook grant into the Page picker.
export async function promoteFacebookGrant(signedIn: SignedIn): Promise<FacebookContinue> {
  const connections = await bakeryConnections()
  const facebook = connections.providers.facebook
  const grants = facebookLoginGrants(await getMongoDb())
  const held = await grants.get(signedIn.actor.userId)
  if (!held || !isFacebook(facebook) || !connections.vault || connections.paused) return 'skipped'
  if (held.expiresAt.getTime() <= Date.now()) {
    await grants.remove(signedIn.actor.userId)
    return 'skipped'
  }
  const tokens = openFacebookLoginGrant(connections, signedIn.actor.userId, held.grantId, held.tokens)
  if (!tokens) {
    await grants.remove(signedIn.actor.userId)
    return 'skipped'
  }
  const { store, membership, bakery } = await bakeryOf(signedIn.actor.userId)
  if (!bakery?.onboardingComplete || !membership || !roleAllows(membership.role, 'manage-connections')) return 'later'
  const result = await holdPendingFacebook(store, connections, signedIn.actor, {
    bakeryId: bakery.id,
    grant: { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, accountId: held.accountId, expiresAt: held.expiresAt },
    accountName: held.accountName, scopes: held.scopes, pages: held.pages,
  })
  await grants.remove(signedIn.actor.userId)
  switch (result) {
    case 'confirm': return 'picker'
    case 'in-use': return 'in-use'
    case 'cancelled':
    case 'expired':
    case 'failed': return 'skipped'
    default: {
      const exhaustive: never = result
      return exhaustive
    }
  }
}

export function facebookContinuePath(result: FacebookContinue, next: string): string {
  switch (result) {
    case 'picker': return '/workspace/connections?facebook=confirm#facebook'
    case 'in-use': return '/workspace/connections?facebook=in-use#facebook'
    case 'later': return '/workspace/onboarding'
    case 'skipped': return next
    default: {
      const exhaustive: never = result
      return exhaustive
    }
  }
}
