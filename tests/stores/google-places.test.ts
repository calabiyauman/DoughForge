import assert from 'node:assert/strict'
import test from 'node:test'
import { setRole } from '../helpers/assistantFixture'
import { connectionFixture } from '../helpers/connectionFixture'
import { ensureImportLimitIndexes } from '@/lib/business-settings/importLimits'
import { googlePlaces, placesEnabled } from '@/lib/google-places/client'
import { runPlaces, type PlacesServices } from '@/lib/google-places/service'
import { mongoPlacesLimits, placeLinks, PLACES_LIMITS } from '@/lib/google-places/store'
import { WorkspaceForbiddenError, WorkspaceValidationError } from '@/lib/workspace/errors'

const SESSION = '3519edfe-0f75-4a30-bfe4-7cbd89340b2c'
const BAKERY = 'ChIJBakeryPlace0001'
const STREET = 'ChIJStreetPlace0001'

const listing = {
  id: BAKERY, displayName: { text: 'Harbor Loaf Bakery' }, formattedAddress: '12 Main St, Millford, MN 55000',
  businessStatus: 'OPERATIONAL', nationalPhoneNumber: '(555) 010-0142', websiteUri: 'https://harborloaf.example/',
  googleMapsUri: 'https://maps.google.com/?cid=1', regularOpeningHours: { weekdayDescriptions: ['Monday: 7:00 AM – 3:00 PM'] },
  rating: 4.7, userRatingCount: 120, attributions: [{ provider: 'Sample Data', providerUri: 'javascript:alert(1)' }],
  types: ['bakery', 'establishment'], addressComponents: [{ longText: '12', types: ['street_number'] }],
}
const street = {
  formattedAddress: '12 Main St, Millford, MN 55000', types: ['street_address'],
  addressComponents: [
    { longText: '12', types: ['street_number'] }, { longText: 'Main Street', types: ['route'] },
    { longText: 'Millford', types: ['locality'] }, { longText: 'Minnesota', shortText: 'MN', types: ['administrative_area_level_1'] },
    { longText: '55000', shortText: '55000', types: ['postal_code'] },
  ],
}

async function setUp() {
  const fixture = await connectionFixture()
  await ensureImportLimitIndexes(fixture.mongo.db)
  const calls: { url: string; headers: Record<string, string>; body: Record<string, unknown> | null }[] = []
  const places: Record<string, unknown> = { [BAKERY]: listing, [STREET]: street }
  const fetcher = (async (input: string, init: RequestInit) => {
    const body = init.body ? JSON.parse(String(init.body)) : null
    calls.push({ url: input, headers: init.headers as Record<string, string>, body })
    if (input.endsWith(':autocomplete')) return Response.json({ suggestions: [{ placePrediction: { placeId: STREET, structuredFormat: { mainText: { text: '12 Main St' } } } }] })
    if (input.endsWith(':searchText')) return Response.json({ places: [listing, { id: 'bad id' }] })
    const place = places[new URL(input).pathname.split('/').pop()!]
    return place ? Response.json(place) : Response.json({ error: {} }, { status: 404 })
  }) as typeof fetch
  const services: PlacesServices = {
    store: fixture.workspace, client: googlePlaces('test-key', fetcher), links: placeLinks(fixture.mongo.db), limits: mongoPlacesLimits(fixture.mongo.db),
  }
  const bakery = await fixture.open()
  const run = (body: Record<string, unknown>, actor = bakery.actor) => runPlaces(services, actor, body)
  return { ...fixture, services, bakery, run, calls, places }
}

test('Google Maps stays off without a key or while paused', () => {
  assert.equal(placesEnabled({}), false)
  assert.equal(placesEnabled({ GOOGLE_API_KEY: ' ' }), false)
  assert.equal(placesEnabled({ GOOGLE_API_KEY: 'k' }), true)
  assert.equal(placesEnabled({ GOOGLE_PLACES_API_KEY: 'k' }), true)
  assert.equal(placesEnabled({ GOOGLE_API_KEY: 'k', DOUGHFORGE_KILL_SWITCH: 'google-places' }), false)
})

test('address suggestions only offer street addresses and end the session with the chosen one', async () => {
  const { run, calls } = await setUp()
  assert.deepEqual(await run({ action: 'suggest', input: '12 Main', session: SESSION }), { suggestions: [{ placeId: STREET, main: '12 Main St', rest: '' }] })
  assert.deepEqual(calls[0].body?.includedPrimaryTypes, ['street_address', 'premise', 'subpremise'])
  assert.equal(calls[0].headers['X-Goog-Api-Key'], 'test-key')
  assert.doesNotMatch(calls[0].url, /test-key/)
  assert.deepEqual(await run({ action: 'address', placeId: STREET, session: SESSION }), {
    address: { address: '12 Main St, Millford, MN 55000', city: 'Millford', region: 'MN', zip: '55000' },
  })
  assert.equal(new URL(calls[1].url).searchParams.get('sessionToken'), SESSION)
  await assert.rejects(run({ action: 'address', placeId: BAKERY, session: SESSION }), { code: 'places_address' })
  await assert.rejects(run({ action: 'suggest', input: '12', session: SESSION }), WorkspaceValidationError)
  await assert.rejects(run({ action: 'suggest', input: '12 Main', session: 'x' }), WorkspaceValidationError)
  await assert.rejects(run({ action: 'address', placeId: '../../etc/passwd', session: SESSION }), WorkspaceValidationError)
})

test('linking a listing stores only its ID', async () => {
  const { run, bakery, mongo, workspace, places } = await setUp()
  const bakeryId = bakery.bakeryId
  const found = await run({ action: 'search', query: 'Harbor Loaf' })
  assert.ok('matches' in found && found.matches.length === 1)
  assert.deepEqual(await run({ action: 'listing', bakeryId }), { listing: null })
  const linked = await run({ action: 'link', bakeryId, placeId: BAKERY })
  assert.ok('listing' in linked && linked.listing)
  assert.equal(linked.listing.phone, '(555) 010-0142')
  assert.deepEqual(linked.listing.hours, ['Monday: 7:00 AM – 3:00 PM'])
  assert.deepEqual(linked.listing.attributions, [{ name: 'Sample Data', url: '' }])
  const stored = JSON.stringify(mongo.collection('bakeries').docs)
  assert.match(stored, new RegExp(BAKERY))
  assert.doesNotMatch(stored, /Harbor Loaf|555\) 010|12 Main/)
  assert.ok(!('googlePlaceId' in (await workspace.getBakery(bakeryId))!))

  delete places[BAKERY]
  assert.deepEqual(await run({ action: 'listing', bakeryId }), { listing: null, missing: true })
  await run({ action: 'unlink', bakeryId })
  assert.deepEqual(await run({ action: 'listing', bakeryId }), { listing: null })
})

test('only owners, managers and people setting up can use Google Maps', async () => {
  const { run, bakery, workspace, open, services, calls } = await setUp()
  const other = await open('other')
  await assert.rejects(run({ action: 'link', bakeryId: other.bakeryId, placeId: BAKERY }), WorkspaceForbiddenError)
  await assert.rejects(run({ action: 'preview', placeId: BAKERY }), WorkspaceForbiddenError)
  await setRole(workspace, bakery.membership, 'employee')
  await assert.rejects(run({ action: 'search', query: 'Harbor' }), WorkspaceForbiddenError)
  await assert.rejects(runPlaces(services, null, { action: 'search', query: 'Harbor' }), { status: 401 })
  assert.equal(calls.length, 0)
  const newcomer = { ...bakery.actor, userId: 'newcomer' }
  const preview = await run({ action: 'preview', placeId: BAKERY }, newcomer)
  assert.ok('listing' in preview && preview.listing?.placeId === BAKERY)
  await assert.rejects(run({ action: 'link', bakeryId: bakery.bakeryId, placeId: BAKERY }, newcomer), WorkspaceForbiddenError)
})

test('lookups are limited, and a link can be removed while Google Maps is off', async () => {
  const { run, bakery, services } = await setUp()
  for (let i = 0; i < PLACES_LIMITS.lookup.personPerTenMinutes; i++) await run({ action: 'search', query: 'Harbor' })
  await assert.rejects(run({ action: 'search', query: 'Harbor' }), { code: 'places_limit' })
  const off = { ...services, client: null }
  await assert.rejects(runPlaces(off, bakery.actor, { action: 'search', query: 'Harbor' }), { code: 'places_off' })
  assert.deepEqual(await runPlaces(off, bakery.actor, { action: 'unlink', bakeryId: bakery.bakeryId }), { listing: null })
})

test('a Google permission failure stays a denied lookup', async () => {
  const { bakery, services } = await setUp()
  const denied = {
    ...services,
    client: googlePlaces('test-key', (async () => Response.json({
      error: { status: 'PERMISSION_DENIED', details: [{ reason: 'ACCESS_DENIED' }] },
    }, { status: 403 })) as typeof fetch),
  }
  await assert.rejects(runPlaces(denied, bakery.actor, { action: 'search', query: 'Harbor' }), { status: 503, code: 'places_denied' })
})
