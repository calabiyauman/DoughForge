import { WorkspaceError } from '@/lib/workspace/errors'
import { isKillSwitchSurfaceDisabled } from '@/lib/workspace/killSwitch'
import { isPlaceId, type AddressSuggestion, type Attribution, type Listing, type ListingMatch, type ListingStatus, type StreetAddress } from './types'

const API = 'https://places.googleapis.com/v1/places'
const ADDRESS_TYPES = ['street_address', 'premise', 'subpremise']

const SUGGEST_FIELDS = [
  'suggestions.placePrediction.placeId', 'suggestions.placePrediction.text.text',
  'suggestions.placePrediction.structuredFormat.mainText.text', 'suggestions.placePrediction.structuredFormat.secondaryText.text',
].join(',')
const ADDRESS_FIELDS = 'formattedAddress,addressComponents,types'
const MATCH_FIELDS = 'places.id,places.displayName,places.formattedAddress,places.businessStatus,places.attributions'
const LISTING_FIELDS = [
  'id', 'displayName', 'formattedAddress', 'businessStatus', 'attributions', 'nationalPhoneNumber', 'websiteUri',
  'googleMapsUri', 'regularOpeningHours.weekdayDescriptions', 'rating', 'userRatingCount', 'movedPlaceId',
].join(',')

export interface PlacesClient {
  suggest(input: string, session: string): Promise<AddressSuggestion[]>
  address(placeId: string, session: string): Promise<StreetAddress>
  search(query: string): Promise<ListingMatch[]>
  listing(placeId: string): Promise<Listing>
}

type Raw = Record<string, unknown>
const record = (value: unknown): Raw => (value && typeof value === 'object' && !Array.isArray(value) ? value as Raw : {})
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const text = (value: unknown, max = 300) => (typeof value === 'string' ? value.trim().slice(0, max) : '')
const localized = (value: unknown) => text(record(value).text)

function webUrl(value: unknown): string {
  const raw = text(value, 2000)
  if (!raw) return ''
  try {
    const url = new URL(raw.startsWith('//') ? `https:${raw}` : raw)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : ''
  } catch {
    return ''
  }
}

function status(value: unknown): ListingStatus {
  switch (value) {
    case 'OPERATIONAL': return 'open'
    case 'CLOSED_TEMPORARILY': return 'temporarily-closed'
    case 'CLOSED_PERMANENTLY': return 'closed'
    default: return 'unknown'
  }
}

function attributions(value: unknown): Attribution[] {
  return list(value).map(record).map(({ provider, providerUri }) => ({ name: text(provider, 120), url: webUrl(providerUri) }))
    .filter(({ name }) => name).slice(0, 10)
}

function match(place: Raw): ListingMatch | null {
  const name = localized(place.displayName)
  if (!isPlaceId(place.id) || !name) return null
  return { placeId: place.id, name, address: text(place.formattedAddress), status: status(place.businessStatus), attributions: attributions(place.attributions) }
}

function streetAddress(place: Raw): StreetAddress {
  const types = list(place.types)
  const parts = list(place.addressComponents).map(record)
  const part = (type: string, short = false) => {
    const found = parts.find(entry => list(entry.types).includes(type))
    return found ? text(short ? found.shortText || found.longText : found.longText || found.shortText, 100) : ''
  }
  const address = text(place.formattedAddress, 240)
  // Only a street address may be kept. A business listing can't be turned into one here.
  const isStreet = types.includes('street_address') || types.includes('subpremise')
    || (types.includes('premise') && !types.includes('establishment'))
  if (!address || !isStreet || !(part('street_number') || part('route') || part('premise'))) {
    throw new WorkspaceError(422, 'places_address', 'Choose a street address, or type it in yourself.')
  }
  const city = part('locality') || part('postal_town') || part('sublocality_level_1') || part('sublocality') || part('administrative_area_level_3')
  return { address, city, region: part('administrative_area_level_1', true), zip: part('postal_code', true) }
}

export function placesKey(env: Record<string, string | undefined> = process.env): string {
  if (isKillSwitchSurfaceDisabled('google-places', env)) return ''
  return (env.GOOGLE_API_KEY ?? '').trim() || (env.GOOGLE_PLACES_API_KEY ?? '').trim()
}

export function placesEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return placesKey(env) !== ''
}

function googleReason(payload: Raw): string {
  const reasons = list(record(payload.error).details).map(record).map(entry => text(entry.reason, 40)).filter(Boolean)
  return reasons[0] ?? ''
}

function googleFailure(status: number | undefined, reason: string): WorkspaceError {
  if (reason === 'API_KEY_INVALID' || status === 401 || status === 403) {
    return new WorkspaceError(503, 'places_denied', 'Google Maps isn’t available in DoughForge right now.')
  }
  if (status === 429) {
    return new WorkspaceError(429, 'places_limit', 'You’ve used Google Maps a lot in a short time. Wait a while, then try again.')
  }
  return new WorkspaceError(502, 'places_failed', 'Google Maps isn’t answering right now. Try again in a few minutes.')
}

export function googlePlaces(key: string, fetcher: typeof fetch = fetch): PlacesClient {
  async function call(url: string, fields: string, body?: Raw): Promise<Raw> {
    const response = await fetcher(url, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': fields },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    }).catch(() => null)
    if (!response) {
      console.error('Google Places request failed:', 'unreachable')
      throw googleFailure(undefined, '')
    }
    const payload = record(await response.json().catch(() => null))
    if (response.ok) return payload
    const google = record(payload.error)
    const reason = googleReason(payload)
    console.error('Google Places request failed:', response.status, text(google.status, 40), reason)
    // Place Details uses GET. A 400 there is a missing place unless Google rejected the key.
    if (response.status === 404 || (response.status === 400 && !body && reason !== 'API_KEY_INVALID')) {
      throw new WorkspaceError(404, 'places_missing', 'Google Maps couldn’t find that place. Search again.')
    }
    throw googleFailure(response.status, reason)
  }

  const details = (placeId: string, fields: string, session?: string) => {
    const params = new URLSearchParams({ languageCode: 'en', regionCode: 'us' })
    if (session) params.set('sessionToken', session)
    return call(`${API}/${encodeURIComponent(placeId)}?${params}`, fields)
  }

  return {
    async suggest(input, session) {
      const result = await call(`${API}:autocomplete`, SUGGEST_FIELDS, {
        input, sessionToken: session, includedPrimaryTypes: ADDRESS_TYPES, languageCode: 'en', regionCode: 'us',
      })
      return list(result.suggestions).flatMap(entry => {
        const prediction = record(record(entry).placePrediction)
        const format = record(prediction.structuredFormat)
        const main = localized(format.mainText) || localized(prediction.text)
        if (!isPlaceId(prediction.placeId) || !main) return []
        return [{ placeId: prediction.placeId, main, rest: localized(format.secondaryText) }]
      }).slice(0, 5)
    },
    async address(placeId, session) {
      return streetAddress(await details(placeId, ADDRESS_FIELDS, session))
    },
    async search(query) {
      const result = await call(`${API}:searchText`, MATCH_FIELDS, {
        textQuery: query, includedType: 'bakery', pageSize: 5, languageCode: 'en', regionCode: 'us',
      })
      return list(result.places).map(place => match(record(place))).filter((entry): entry is ListingMatch => entry !== null).slice(0, 5)
    },
    async listing(placeId) {
      const place = await details(placeId, LISTING_FIELDS)
      const found = match(place)
      if (!found) throw new WorkspaceError(404, 'places_missing', 'Google Maps couldn’t find that place. Search again.')
      const rating = typeof place.rating === 'number' && place.rating >= 1 && place.rating <= 5 ? place.rating : null
      return {
        ...found,
        phone: text(place.nationalPhoneNumber, 40),
        website: webUrl(place.websiteUri),
        mapsUrl: webUrl(place.googleMapsUri),
        hours: list(record(place.regularOpeningHours).weekdayDescriptions).map(day => text(day, 160)).filter(Boolean).slice(0, 7),
        rating,
        ratings: typeof place.userRatingCount === 'number' && place.userRatingCount > 0 ? Math.floor(place.userRatingCount) : 0,
        movedTo: isPlaceId(place.movedPlaceId) ? place.movedPlaceId : '',
      }
    },
  }
}
