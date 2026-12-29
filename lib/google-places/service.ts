import type { AccessStore } from '@/lib/business-settings/service'
import { assertMembershipAction } from '@/lib/workspace/authorization'
import { WorkspaceAuthError, WorkspaceError, WorkspaceForbiddenError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { assertKillSwitchOpen } from '@/lib/workspace/killSwitch'
import type { WorkspaceActor } from '@/lib/workspace/types'
import type { PlacesClient } from './client'
import type { PlaceLinks, PlacesLimits, PlacesUse } from './store'
import { isPlaceId, isSessionToken, MAX_PLACE_INPUT, MIN_ADDRESS_INPUT, type AddressSuggestion, type Listing, type ListingMatch, type StreetAddress } from './types'

export interface PlacesServices {
  store: AccessStore
  client: PlacesClient | null
  links: PlaceLinks
  limits: PlacesLimits
}

export type PlacesRequest =
  | { action: 'suggest'; input: string; session: string }
  | { action: 'address'; placeId: string; session: string }
  | { action: 'search'; query: string }
  | { action: 'preview'; placeId: string }
  | { action: 'listing'; bakeryId: string }
  | { action: 'link'; bakeryId: string; placeId: string }
  | { action: 'unlink'; bakeryId: string }

export type PlacesReply =
  | { suggestions: AddressSuggestion[] }
  | { address: StreetAddress }
  | { matches: ListingMatch[] }
  | { listing: Listing | null; missing?: boolean }

const invalid = (message: string) => new WorkspaceValidationError([message])

function words(value: unknown, min: number, message: string): string {
  const clean = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
  if (clean.length < min || clean.length > MAX_PLACE_INPUT) throw invalid(message)
  return clean
}

export function readPlacesRequest(body: unknown): PlacesRequest {
  const { action, input, session, placeId, query, bakeryId } = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const place = () => { if (!isPlaceId(placeId)) throw invalid('Choose a place from the list.'); return placeId }
  const token = () => { if (!isSessionToken(session)) throw invalid('Start typing your address again.'); return session }
  const bakery = () => { if (typeof bakeryId !== 'string' || !bakeryId) throw new WorkspaceForbiddenError(); return bakeryId }
  switch (action) {
    case 'suggest': return { action, input: words(input, MIN_ADDRESS_INPUT, 'Type a little more of your address.'), session: token() }
    case 'address': return { action, placeId: place(), session: token() }
    case 'search': return { action, query: words(query, 2, 'Enter your bakery’s name and city.') }
    case 'preview': return { action, placeId: place() }
    case 'listing':
    case 'unlink': return { action, bakeryId: bakery() }
    case 'link': return { action, bakeryId: bakery(), placeId: place() }
    default: throw invalid('Choose what to look up.')
  }
}

export async function runPlaces(services: PlacesServices, actor: WorkspaceActor | null, body: unknown): Promise<PlacesReply> {
  if (!actor?.userId) throw new WorkspaceAuthError()
  const [member] = await services.store.findMembershipsByUser(actor.userId)
  if (member) {
    if (member.userId !== actor.userId) throw new WorkspaceForbiddenError()
    assertMembershipAction(member, member.bakeryId, 'update-bakery')
  } else {
    assertKillSwitchOpen('new-onboarding')
  }
  const request = readPlacesRequest(body)
  if ('bakeryId' in request && request.bakeryId !== member?.bakeryId) throw new WorkspaceForbiddenError()
  // Removing a link works even while Google Maps is off.
  if (request.action === 'unlink') {
    await services.links.write(request.bakeryId, null)
    return { listing: null }
  }

  assertKillSwitchOpen('google-places')
  const { client } = services
  if (!client) throw new WorkspaceError(503, 'places_off', 'Google Maps isn’t available in DoughForge right now.')
  const spend = async (use: PlacesUse) => {
    if (!await services.limits.take(use, actor.userId, member?.bakeryId ?? `setup-${actor.userId}`)) {
      throw new WorkspaceError(429, 'places_limit', 'You’ve used Google Maps a lot in a short time. Wait a while, then try again.')
    }
  }

  switch (request.action) {
    case 'suggest':
      await spend('suggest')
      return { suggestions: await client.suggest(request.input, request.session) }
    case 'address':
      await spend('lookup')
      return { address: await client.address(request.placeId, request.session) }
    case 'search':
      await spend('lookup')
      return { matches: await client.search(request.query) }
    case 'preview':
      if (member) throw new WorkspaceForbiddenError()
      await spend('lookup')
      return { listing: await client.listing(request.placeId) }
    case 'listing': {
      const placeId = await services.links.read(request.bakeryId)
      if (!placeId) return { listing: null }
      await spend('lookup')
      try {
        const listing = await client.listing(placeId)
        // Google sometimes replaces an ID. Keep the current one.
        if (listing.placeId !== placeId) await services.links.write(request.bakeryId, listing.placeId)
        return { listing }
      } catch (error) {
        if (error instanceof WorkspaceError && error.code === 'places_missing') return { listing: null, missing: true }
        throw error
      }
    }
    case 'link': {
      await spend('lookup')
      const listing = await client.listing(request.placeId)
      await services.links.write(request.bakeryId, listing.placeId)
      return { listing }
    }
    default: {
      const exhaustive: never = request
      return exhaustive
    }
  }
}
