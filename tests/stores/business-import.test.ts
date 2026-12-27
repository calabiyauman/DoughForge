import assert from 'node:assert/strict'
import test from 'node:test'
import type { Db } from 'mongodb'
import { setRole } from '../helpers/assistantFixture'
import { connectionFixture } from '../helpers/connectionFixture'
import { location } from '../helpers/FakeSquare'
import { FakeWeb } from '../helpers/FakeWeb'
import { ensureImportLimitIndexes, IMPORT_LIMITS, mongoImportLimits } from '@/lib/business-settings/importLimits'
import { importProfile, type ImportServices } from '@/lib/business-settings/importProfile'
import { facebookListing, googleListing } from '@/lib/business-settings/providerListings'
import { loadSettings, saveSettings } from '@/lib/business-settings/service'
import type { BusinessSettings, SettingsStore } from '@/lib/business-settings/store'
import { WorkspaceError, WorkspaceForbiddenError, WorkspaceNotFoundError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { TENANT_COLLECTIONS } from '@/lib/workspace/tenantCollections'
import { compareProfile } from '@/public/business-settings/import.js'

const HOURS = { periods: [
  ...['TUE', 'WED', 'THU', 'FRI'].map(day => ({ day_of_week: day, start_local_time: '07:00', end_local_time: '15:00' })),
  { day_of_week: 'SAT', start_local_time: '08:00:00', end_local_time: '13:00:00' },
] }
const MAIN = {
  name: 'Main Street', business_name: 'Corner Bakery', description: 'Bread & pies', phone_number: '+1 617-555-0142', business_email: 'Hello@cornerbakery.com', website_url: 'http://cornerbakery.com',
  address: { address_line_1: '12 Mill St', locality: 'Salem', administrative_district_level_1: 'MA', postal_code: '01970', country: 'US' }, business_hours: HOURS,
  instagram_username: 'cornerbakery', facebook_url: 'facebook.com/cornerbakery', twitter_username: 'corner', tax_ids: { eu_vat: 'PERSONAL tax' }, coordinates: { latitude: 1, longitude: 2 },
}

async function setUp() {
  const fixture = await connectionFixture()
  await ensureImportLimitIndexes(fixture.mongo.db)
  const web = new FakeWeb()
  const services: ImportServices = {
    store: fixture.workspace, limits: mongoImportLimits(fixture.mongo.db), network: web.network, connections: async () => fixture.connections,
  }
  const bakery = await fixture.open()
  await fixture.workspace['db'].collection('bakeries').updateOne({ id: bakery.bakeryId }, { $set: { onboardingComplete: true } })
  const run = (input: Record<string, unknown>, actor = bakery.actor) => importProfile(services, actor, { bakeryId: bakery.bakeryId, ...input })
  return { ...fixture, web, services, bakery, run }
}

const byKey = (found: Array<{ key: string; value: string }>) => Object.fromEntries(found.map(({ key, value }) => [key, value]))

test('owners and managers can import. Employees, strangers and other bakeries can’t', async t => {
  const { bakery, run, open, workspace, web, services } = await setUp()
  await web.start()
  t.after(() => web.stop())
  web.pages['flourhouse.com/'] = '<title>Flour House</title>'
  const website = { source: 'website', address: 'flourhouse.com', ownSite: true }
  for (const role of ['owner', 'manager'] as const) {
    await setRole(workspace, bakery.membership, role)
    assert.equal((await run(website)).choices[0].found.find(({ key }) => key === 'name')?.value, 'Flour House')
  }
  web.visited.length = 0
  await setRole(workspace, bakery.membership, 'employee')
  await assert.rejects(run(website), WorkspaceForbiddenError)
  await assert.rejects(run({ source: 'square' }), WorkspaceForbiddenError)
  await setRole(workspace, bakery.membership, 'owner')
  const other = await open('other')
  await assert.rejects(run(website, other.actor), WorkspaceForbiddenError)
  await assert.rejects(run(website, { ...bakery.actor, userId: 'stranger' }), WorkspaceNotFoundError)
  await assert.rejects(importProfile(services, null, website), { status: 401 })
  await assert.rejects(run({ ...website, ownSite: undefined }), WorkspaceValidationError)
  await assert.rejects(run({ ...website, ownSite: 'yes' }), WorkspaceValidationError)
  await assert.rejects(run({ source: 'facebook' }), WorkspaceValidationError)
  await assert.rejects(run({ source: 'google' }), WorkspaceValidationError)
  assert.equal(web.visited.length, 0)
})

test('the pause switch stops website imports', async t => {
  const { run } = await setUp()
  const before = process.env.DOUGHFORGE_KILL_SWITCH
  t.after(() => { if (before === undefined) delete process.env.DOUGHFORGE_KILL_SWITCH; else process.env.DOUGHFORGE_KILL_SWITCH = before })
  process.env.DOUGHFORGE_KILL_SWITCH = 'website-import'
  await assert.rejects(run({ source: 'website', address: 'flourhouse.com', ownSite: true }), { status: 503, code: 'kill_switch' })
})

test('limits are shared between servers, per person and per bakery, and mistakes don’t count', async () => {
  const { bakery, run, mongo, web } = await setUp()
  web.addresses['flourhouse.com'] = ['10.0.0.1']
  for (let attempt = 0; attempt < 10; attempt++) await assert.rejects(run({ source: 'website', address: 'localhost', ownSite: true }), { code: 'website_address' })
  const tries = await Promise.allSettled(Array.from({ length: IMPORT_LIMITS.personPerTenMinutes + 4 }, () => run({ source: 'website', address: 'flourhouse.com', ownSite: true })))
  const codes = tries.map(result => result.status === 'rejected' && result.reason instanceof WorkspaceError ? result.reason.code : '')
  assert.equal(codes.filter(code => code === 'website_unreachable').length, IMPORT_LIMITS.personPerTenMinutes)
  assert.equal(codes.filter(code => code === 'import_limit').length, 4)

  // Two servers, many people, one bakery.
  const servers = [mongoImportLimits(mongo.db as Db), mongoImportLimits(mongo.db as Db)]
  const allowed = await Promise.all(Array.from({ length: IMPORT_LIMITS.bakeryPerDay + 5 }, (_, index) => servers[index % 2].take(`person-${index}`, 'busy-bakery')))
  assert.equal(allowed.filter(Boolean).length, IMPORT_LIMITS.bakeryPerDay)
  assert.equal(await servers[0].take('person-1', 'another-bakery'), true)
  const rows = mongo.collection('profileImportLimits').docs
  assert.doesNotMatch(JSON.stringify(rows), /owner|person-1|flourhouse/)
  assert.ok(rows.every(row => row.expiresAt instanceof Date && row.expiresAt.getTime() <= Date.now() + 86_400_000))
  assert.ok((TENANT_COLLECTIONS as readonly string[]).includes('profileImportLimits'))
  assert.ok(rows.some(row => row.bakeryId === bakery.bakeryId))
})

test('Square gives one choice per open location, with only the public details', async () => {
  const { bakery, run, square, mongo } = await setUp()
  await assert.rejects(run({ source: 'square' }), WorkspaceNotFoundError)
  await bakery.connect()
  square.merchants['M-ONE'].locations = [
    location('L1', MAIN), location('L2', { name: 'Harbor', business_name: undefined, phone_number: undefined, address: undefined, business_hours: { periods: [{ day_of_week: 'MON', start_local_time: '9', end_local_time: '17:00' }] } }), location('L3', { name: 'Old shop', status: 'INACTIVE' }),
  ]
  const saved = JSON.stringify([mongo.collection('bakeries').docs, mongo.collection('locations').docs])
  square.requests.length = 0
  const { choices } = await run({ source: 'square' })
  assert.deepEqual(choices.map(({ name }) => name), ['Main Street', 'Harbor'])
  assert.deepEqual(byKey(choices[0].found), {
    name: 'Corner Bakery', about: 'Bread & pies', phone: '+16175550142', email: 'hello@cornerbakery.com', address: '12 Mill St, Salem, MA 01970', hours: 'Tue–Fri 7 am–3 pm\nSat 8 am–1 pm',
    website: 'https://cornerbakery.com/', instagram: 'https://instagram.com/cornerbakery', facebook: 'https://facebook.com/cornerbakery',
  })
  assert.ok(choices[0].found.every(({ source, from }) => source === 'Square' && from === 'Main Street'))
  // The account's name stands in where a location has none, and unclear hours are left for a person.
  assert.deepEqual(choices[1].found.map(({ key, value, unsure }) => [key, value, !!unsure]), [['name', 'Corner Bakery LLC', false], ['hours', 'MON hours unclear', true]])
  assert.doesNotMatch(JSON.stringify(choices), /PERSONAL|SECRET|L1|M-ONE|latitude/)
  assert.deepEqual(square.requests.map(({ path }) => path), ['/v2/locations', '/v2/merchants/me'])
  // Finding details changes nothing.
  assert.equal(JSON.stringify([mongo.collection('bakeries').docs, mongo.collection('locations').docs]), saved)
})

test('Square hours may have one digit, as in Square’s own examples', async () => {
  const { bakery, run, square } = await setUp()
  await bakery.connect()
  const hoursFor = async (...periods: Array<[unknown, unknown, unknown]>) => {
    square.merchants['M-ONE'].locations = [location('L1', { business_hours: { periods: periods.map(([day_of_week, start_local_time, end_local_time]) => ({ day_of_week, start_local_time, end_local_time })) } })]
    const row = (await run({ source: 'square' })).choices[0].found.find(({ key }) => key === 'hours')
    return [row?.value, !!row?.unsure]
  }
  assert.deepEqual(await hoursFor(['MON', '8:30:00', '21:00:00'], ['TUE', '08:30', '21:00']), ['Mon–Tue 8:30 am–9 pm', false])
  assert.deepEqual(await hoursFor(['WED', '7:00', '9:30:00']), ['Wed 7 am–9:30 am', false])
  assert.deepEqual(await hoursFor(['FRI', '8:30:00', undefined], ['XYZ', '8:30:00', '9:00:00']), ['FRI hours unclear\nA day hours unclear', true])
  assert.equal((await hoursFor(['SAT', '8:3', '9:00:00']))[1], true)
  assert.equal((await hoursFor(['SAT', '30:00:00', '31:00:00']))[1], true)
})

test('Square problems are explained, and another bakery’s connection is never used', async () => {
  const { bakery, run, square, open, services, workspace } = await setUp()
  await bakery.connect()
  const other = await open('other')
  await workspace['db'].collection('bakeries').updateOne({ id: other.bakeryId }, { $set: { onboardingComplete: true } })
  await assert.rejects(importProfile(services, other.actor, { bakeryId: other.bakeryId, source: 'square' }), WorkspaceNotFoundError)
  await assert.rejects(importProfile(services, other.actor, { bakeryId: bakery.bakeryId, source: 'square' }), WorkspaceForbiddenError)
  square.merchants['M-ONE'].locations = [location('L1', { phone_number: 5 })]
  await assert.rejects(run({ source: 'square' }), { status: 502 })
  square.status = 500
  await assert.rejects(run({ source: 'square' }), { status: 503 })
  square.status = 200
  square.revokeAll('M-ONE')
  await assert.rejects(run({ source: 'square' }), { status: 409, code: 'connection_needs_reconnecting' })
  await assert.rejects(run({ source: 'square' }), { status: 409 })
})

test('confirming saves through the usual check, so an older page can’t overwrite newer settings', async () => {
  const { bakery, run, square, workspace, mongo } = await setUp()
  await bakery.connect()
  square.merchants['M-ONE'].locations = [location('L1', MAIN)]
  let record: BusinessSettings | null = null
  const settings: SettingsStore = {
    read: async () => record,
    write: async (_bakeryId, revision, profile) => {
      if ((record?.revision ?? 0) !== revision) throw new WorkspaceError(409, 'settings_changed', 'Settings changed elsewhere. Reload before saving again.')
      return record = { revision: revision + 1, profile }
    },
  }
  const before = await loadSettings(workspace, settings, bakery.actor)
  const operations = JSON.stringify(mongo.collection('bakeries').docs)
  const { choices: [{ found }] } = await run({ source: 'square' })
  const rows = compareProfile(found, before.profile.values)
  assert.deepEqual(rows.filter(({ conflict }) => conflict).map(({ key }) => key), ['name', 'hours'])
  const chosen = rows.filter(({ conflict }) => !conflict)
  const profile = {
    values: { ...before.profile.values, ...Object.fromEntries(chosen.map(({ key, value }) => [key, value])) },
    sources: Object.fromEntries(chosen.map(({ key, source }) => [key, source])),
  }
  const body = { bakeryId: bakery.bakeryId, revision: before.revision, profile }
  const saved = await saveSettings(workspace, settings, bakery.actor, body)
  assert.equal(saved.profile.values.name, 'Little Loaves')
  assert.equal(saved.profile.values.hours, before.profile.values.hours)
  assert.equal(saved.profile.values.phone, '+16175550142')
  assert.equal(saved.profile.sources.phone, 'Square')
  await assert.rejects(saveSettings(workspace, settings, bakery.actor, body), { status: 409 })
  // Shop hours, pages and everything else about the bakery are as they were.
  assert.equal(JSON.stringify(mongo.collection('bakeries').docs), operations)
})

test('Google’s own fields are ready for sign-in, and a home address stays out', () => {
  const place = {
    name: 'locations/123', title: 'Flour House', phoneNumbers: { primaryPhone: '(617) 555-0142', additionalPhones: ['617-555-0199'] }, categories: { primaryCategory: { name: 'categories/gcid:bakery', displayName: 'Bakery' } },
    storefrontAddress: { regionCode: 'US', postalCode: '01970', administrativeArea: 'MA', locality: 'Salem', addressLines: ['12 Mill St'] }, websiteUri: 'http://flourhouse.com/?utm=google',
    regularHours: { periods: [...['TUESDAY', 'WEDNESDAY'].map(day => ({ openDay: day, openTime: { hours: 7 }, closeDay: day, closeTime: { hours: 15, minutes: 30 } })), { openDay: 'SATURDAY', openTime: {}, closeDay: 'SATURDAY', closeTime: { hours: 24 } }] },
    metadata: { mapsUri: 'https://maps.google.com/maps?cid=123', newReviewUri: 'https://search.google.com/x', placeId: 'PLACE' }, profile: { description: `${'Good bread. '.repeat(62)}` },
    serviceItems: [{ freeFormServiceItem: { category: 'gcid:bakery', label: { displayName: 'Wedding cakes' } } }, { structuredServiceItem: { serviceTypeId: 'job_type_id:x' } }], labels: ['PRIVATE label'],
  }
  const { name, found } = googleListing(place)
  assert.equal(name, 'Flour House')
  const { about, ...rest } = byKey(found)
  assert.deepEqual(rest, {
    name: 'Flour House', phone: '6175550142', category: 'Bakery', website: 'https://flourhouse.com/', hours: 'Tue–Wed 7 am–3:30 pm\nSat open 24 hours',
    google: 'https://maps.google.com/maps?cid=123', address: '12 Mill St, Salem, MA, 01970, US', services: 'Wedding cakes',
  })
  assert.ok(about.length <= 700 && about.endsWith('bread.'))
  assert.equal(byKey(googleListing({ ...place, serviceArea: { businessType: 'CUSTOMER_LOCATION_ONLY' } }).found).address, undefined)
  assert.equal(byKey(googleListing({ ...place, serviceArea: { businessType: 'CUSTOMER_AND_BUSINESS_LOCATION' } }).found).address, rest.address)
  const overnight = googleListing({ title: 'X', regularHours: { periods: [{ openDay: 'FRIDAY', openTime: { hours: 18 }, closeDay: 'SATURDAY', closeTime: { hours: 2 } }] } })
  assert.deepEqual(overnight.found.filter(({ key }) => key === 'hours').map(({ value, unsure }) => [value, unsure]), [['Fri 18:00–Sat 02:00', true]])
  for (const odd of [null, 'x', [], { title: 5, phoneNumbers: 'x', regularHours: [], serviceItems: {} }]) assert.deepEqual(googleListing(odd).found, [])
})

test('Facebook’s own fields are ready for sign-in, with a linked Instagram account', () => {
  const page = {
    id: '1', name: 'Flour House', about: 'Small-batch bread', description: 'Baked daily since 2019', category: 'Bakery', phone: '+1 617-555-0142', emails: ['hi@flourhouse.com'], website: 'http://flourhouse.com, www.tiktok.com/@flourhouse',
    link: 'https://www.facebook.com/flourhouse', username: 'flourhouse', hours: { tue_1_open: '07:00', tue_1_close: '12:00', tue_2_open: '13:00', tue_2_close: '15:00' }, products: 'Bread, pies',
    single_line_address: '12 Mill St, Salem, MA, 01970', location: { street: 'Other', latitude: 1 }, instagram_business_account: { id: '2', username: 'flourhouse' }, access_token: 'SECRET', fan_count: 90,
  }
  // Meta sends only the ID unless the request names the username too.
  assert.equal(byKey(facebookListing({ ...page, instagram_business_account: { id: '2' } }).found).instagram, undefined)
  const { found } = facebookListing(page)
  assert.deepEqual(found.map(({ key, value }) => [key, value]), [
    ['name', 'Flour House'], ['about', 'Small-batch bread'], ['about', 'Baked daily since 2019'], ['category', 'Bakery'], ['phone', '+16175550142'], ['email', 'hi@flourhouse.com'], ['hours', 'Tue 7 am–12 pm, 1 pm–3 pm'], ['services', 'Bread, pies'],
    ['facebook', 'https://www.facebook.com/flourhouse'], ['address', '12 Mill St, Salem, MA, 01970'], ['website', 'https://flourhouse.com/'], ['tiktok', 'https://www.tiktok.com/@flourhouse'], ['instagram', 'https://instagram.com/flourhouse'],
  ])
  assert.equal(byKey(facebookListing({ name: 'X', location: { street: '1 High St', city: 'Salem', state: 'MA', zip: '01970' } }).found).address, '1 High St, Salem, MA 01970')
  assert.equal(byKey(facebookListing({ name: 'X', location: { city: 'Salem' } }).found).address, undefined)
  assert.deepEqual(facebookListing({ hours: 5, emails: 'x', location: 3 }).found, [])
  assert.deepEqual(facebookListing({ hours: 'Most days' }).found.map(({ value, unsure }) => [value, unsure]), [['Most days', true]])
})
