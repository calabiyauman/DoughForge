// What the browser sees from Google Places. Only a place ID is ever stored.

export type Attribution = { name: string; url: string }

export type AddressSuggestion = { placeId: string; main: string; rest: string }

export type StreetAddress = { address: string; city: string; region: string; zip: string }

export type ListingStatus = 'open' | 'temporarily-closed' | 'closed' | 'unknown'

export type ListingMatch = { placeId: string; name: string; address: string; status: ListingStatus; attributions: Attribution[] }

export type Listing = ListingMatch & {
  phone: string
  website: string
  mapsUrl: string
  hours: string[]
  rating: number | null
  ratings: number
  movedTo: string
}

export const MIN_ADDRESS_INPUT = 4
export const MAX_PLACE_INPUT = 200

export function isPlaceId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{10,2048}$/.test(value)
}

export function isSessionToken(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}
