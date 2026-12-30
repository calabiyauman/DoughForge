import type { SquareListing } from '@/lib/connections/square'
import { isObject } from '@/public/business-settings/profile.js'
import { readStructured } from '@/public/business-settings/import.js'
import { listing, type ImportChoice } from './listing'

// Turns one provider's own fields into values to review. Reading an account happens elsewhere.

type Add = ReturnType<typeof listing>['add']
type Shape = Record<string, unknown>

const object = (value: unknown): Shape => isObject(value) ? value as Shape : {}
const text = (value: unknown): string => typeof value === 'string' ? value.trim() : ''

export function squareListing(location: SquareListing): ImportChoice {
  const { add, results } = listing('Square')
  const { name, businessName, description, phone, email, website, address, hours, instagram, facebook } = location
  add('name', businessName, name)
  add('about', description, name)
  add('phone', phone, name)
  add('email', email, name)
  add('address', address.join(', '), name)
  add('hours', hours.join('\n'), name)
  // Square documents some links without "https://". An old http address is kept as https.
  add('website', secure(website), name)
  if (instagram) add('instagram', `@${instagram.replace(/^@/, '')}`, name)
  add('facebook', secure(facebook), name)
  return { name, found: results(), notes: [] }
}

function secure(link: string): string {
  return link.replace(/^http:\/\//i, 'https://')
}

// The parser is the one already used for pasted text, so both give the same result.
function structured(data: Shape, add: Add, from: string) {
  readStructured(data, (key, value) => {
    if (typeof value === 'string') add(key as Parameters<Add>[0], key === 'website' ? secure(value) : value, from)
  })
}

// Not connected yet. Google has to approve DoughForge before anyone can sign in to it here.
/** @param location A Location from Google's Business Information service, version 1. */
export function googleListing(location: unknown): ImportChoice {
  const { title, phoneNumbers, categories, storefrontAddress, websiteUri, regularHours, serviceArea, metadata, profile, serviceItems } = object(location)
  const name = text(title) || 'Google Business Profile'
  const { add, results } = listing('Google Business Profile')
  structured({
    title, phoneNumbers, categories, websiteUri, regularHours, profile,
    metadata: { mapsUri: object(metadata).mapsUri },
    // The owner told Google that customers don't come to this address, so it may be a home.
    ...(object(serviceArea).businessType !== 'CUSTOMER_LOCATION_ONLY' && { storefrontAddress }),
  }, add, name)
  const services = (Array.isArray(serviceItems) ? serviceItems : []).slice(0, 30)
    .map(item => text(object(object(object(item).freeFormServiceItem).label).displayName)).filter(Boolean)
  add('services', services.join(', '), name)
  return { name, found: results(), notes: [] }
}

/**
 * @param page A Facebook Page. Meta returns only an ID for the linked Instagram account unless the
 * request asks for `instagram_business_account{id,username}`.
 */
export function facebookListing(page: unknown): ImportChoice {
  const { name: title, about, description, category, phone, emails, website, link, username, hours, products, single_line_address: line, location, instagram_business_account: instagram } = object(page)
  const name = text(title) || 'Facebook Page'
  const { add, results } = listing('Facebook')
  structured({ name: title, about, description, category, phone, emails, hours, products, link }, add, name)
  if (text(username)) add('facebook', `@${text(username)}`, name)
  const { street, city, state, zip } = object(location)
  add('address', text(line) || (text(street) ? [text(street), text(city), [text(state), text(zip)].filter(Boolean).join(' ')].filter(Boolean).join(', ') : ''), name)
  // People often list several addresses in this one box.
  for (const address of text(website).split(/[\s,]+/).slice(0, 5)) add('website', secure(address), name)
  const handle = text(object(instagram).username)
  if (handle) add('instagram', `@${handle}`, name)
  return { name, found: results(), notes: [] }
}

/** @param profile An Instagram professional account. */
export function instagramListing(profile: unknown): ImportChoice {
  const { name: title, username, biography, website } = object(profile)
  const handle = text(username)
  const name = handle ? `@${handle}` : text(title) || 'Instagram'
  const { add, results } = listing('Instagram')
  add('name', text(title), name)
  add('about', text(biography), name)
  add('website', secure(text(website)), name)
  if (handle) add('instagram', `@${handle}`, name)
  return { name, found: results(), notes: [] }
}
