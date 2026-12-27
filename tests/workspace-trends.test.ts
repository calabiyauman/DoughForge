import assert from 'node:assert/strict'
import test from 'node:test'
import { lookupArea } from '../lib/trends/areaWeather'
import { runBatch } from '../lib/trends/eventSchedule'
import { scanEvents, type EventScan } from '../lib/trends/localEvents'
import { localPlan } from '../lib/trends/localPlan'
import { recommendEvents } from '../lib/trends/recommendEvents'
import { WorkspaceAuthError, WorkspaceForbiddenError, WorkspaceNotFoundError, WorkspaceValidationError } from '../lib/workspace/errors'
import { toPublicLocation } from '../lib/workspace/locations'
import { MemoryWorkspaceStore } from '../lib/workspace/memoryStore'
import { KAY_AND_ROSE_PILOT_FIXTURE } from '../lib/workspace/pilotFixture'
import { buildBakeryRestoreSnapshot } from '../lib/workspace/restore'
import { completeOnboarding, exportBakeryBackup, getPlannerProfile } from '../lib/workspace/service'
import { parseOnboardingInput } from '../lib/workspace/validation'

const today = '2026-12-26'
const now = new Date('2026-12-27T05:15:00Z')
const owner = { userId: 'baker', name: 'Test', email: 'baker@example.test' }
const other = { ...owner, userId: 'other' }
const prefs = { enabled: true, zip: '55108', miles: 20, stretch: 95 }
const location = { name: 'Test Bakery', city: 'Saint Paul', region: 'MN', events: prefs }
const input = { ...KAY_AND_ROSE_PILOT_FIXTURE, locations: [location] }
const center = { lat: 44.98, lon: -93.18 }
const scan: EventScan = {
  ...center, zip: prefs.zip, timezone: 'America/Chicago', scanned: today, partial: false, capped: false,
  through: '2027-12-26', events: [],
}

test('saved location IDs survive edits; auth, tenant isolation, and public projection', async () => {
  const store = new MemoryWorkspaceStore()
  await assert.rejects(getPlannerProfile(store, null), WorkspaceAuthError)
  await assert.rejects(getPlannerProfile(store, other), WorkspaceForbiddenError)
  const first = await completeOnboarding(store, owner, parseOnboardingInput(input))
  const id = first.locations[0].id
  const second = await completeOnboarding(store, other, KAY_AND_ROSE_PILOT_FIXTURE)
  const foreign = second.locations[0].id
  await assert.rejects(getPlannerProfile(store, owner, foreign), WorkspaceNotFoundError)
  await assert.rejects(completeOnboarding(store, owner, { ...input, locations: [{ ...location, id: foreign }] }), WorkspaceValidationError)
  const events = { ...prefs, miles: 50 }
  await completeOnboarding(store, owner, parseOnboardingInput({ ...input, locations: [
    { ...location, id, name: 'New label', events },
    { name: 'Portland', city: 'Portland', region: 'OR', events: { ...prefs, zip: '97204' } },
  ] }))
  const profile = await getPlannerProfile(store, owner, id)
  assert.deepEqual(profile.selected.events, events)
  assert.deepEqual(toPublicLocation(profile.selected), { id, name: 'New label', city: location.city, region: 'MN' })
  const next = profile.locations.find(l => l.id !== id)!
  assert.equal((await getPlannerProfile(store, owner, next.id)).selected.events?.zip, '97204')
  assert.equal((await getPlannerProfile(store, other)).selected.events, undefined)
  const backup = await exportBakeryBackup(store, owner)
  const restored = buildBakeryRestoreSnapshot(backup, first.bakery.id, owner.userId, 'owner', new Set())
  assert.deepEqual(restored.snapshot.locations.find(l => l.id === id)?.events, events)
})

test('strict limits, state, timezone and consent; leading zero ZIPs survive', () => {
  for (const patch of [{ miles: 0 }, { miles: 1.5 }, { stretch: 20 }, { stretch: 201 }, { zip: '9021' }, { enabled: 'true' }]) {
    assert.throws(() => parseOnboardingInput({ ...input, locations: [{ ...location, events: { ...prefs, ...patch } }] }), WorkspaceValidationError)
  }
  assert.throws(() => parseOnboardingInput({ ...input, timezone: 'Not/AZone' }), WorkspaceValidationError)
  assert.throws(() => parseOnboardingInput({ ...input, locations: [{ ...location, region: 'XX' }] }), WorkspaceValidationError)
  const east = { ...location, region: 'MA', events: { ...prefs, zip: '02108', stretch: null } }
  assert.equal(parseOnboardingInput({ ...input, locations: [east] }).locations[0].events?.zip, '02108')
})

test('no ZIP lookups without consent; use area time at midnight, never expose other ZIP leads', async () => {
  let loads = 0
  const load = async () => { loads++; return { scan, background: false } }
  const weather = async () => { loads++; return null }
  const off = await localPlan({ ...location, events: { ...prefs, enabled: false } }, 'America/New_York', now, load, weather)
  assert.equal(off.area, null)
  assert.equal(off.calendar.today, '2026-12-27')
  assert.equal(loads, 0)
  const plan = await localPlan(location, 'America/New_York', now, load, weather)
  assert.equal(plan.calendar.today, today)
  assert.deepEqual(plan.area?.near.map(e => e.name), ['Minnesota State Fair'])
  assert.match(plan.area!.near[0].why, /1,923,325.*2026/)
  assert.equal(plan.area?.forecast.length, 0)
  assert.equal(plan.area?.stretch.length, 0)
  const missing = await localPlan(location, 'UTC', now, async () => { throw Error() }, weather)
  assert.equal(missing.area, null)
  assert.ok(missing.calendar.events.length)
})

test('weather uses only ZIP and rounded center, validates NWS URL and catches mismatched state', async () => {
  const urls: string[] = []
  const read = async (url: string) => {
    urls.push(url)
    if (url.includes('zippopotam')) return { 'post code': prefs.zip, places: [{ 'state abbreviation': 'MN', latitude: '44.9806', longitude: '-93.1771' }] }
    if (url.includes('/points/')) return { properties: { timeZone: 'America/Chicago', forecast: 'https://api.weather.gov/gridpoints/MPX/32,42/forecast' } }
    return { properties: { periods: [{ temperature: 32, temperatureUnit: 'F', shortForecast: 'Snow', name: 'Tonight' }] } }
  }
  const area = await lookupArea(prefs.zip, read)
  assert.deepEqual(area?.forecast, ['Tonight: Snow, 32°F'])
  assert.equal(urls[1], 'https://api.weather.gov/points/44.98,-93.18')
  const untrusted = await lookupArea(prefs.zip, url => url.includes('points') ?
    Promise.resolve({ properties: { forecast: 'https://untrusted.test/forecast' } }) : read(url))
  assert.deepEqual(untrusted?.forecast, [])
  assert.ok(!urls.some(url => url.includes('untrusted')))
  const mismatch = await localPlan({ ...location, region: 'WA' }, 'UTC', now, async () => ({ scan, background: true }), async () => area)
  assert.equal(mismatch.area, null)
  assert.match(mismatch.notice, /do not match/)
})

test('rank reviewed openings ahead of public leads, hard cap stretch; no unsupported crowd claims', () => {
  const events = [20, 95, 95, 95, 95.01, 30].map((miles, i) => ({
    name: i === 5 ? 'Big Fair' : 'Farmers Market', place: 'Market Hall, Test, MN', miles, start: `2027-01-0${i + 1}`,
    source: 'https://example.org/', url: `https://suumer.com/e/${i}`,
  }))
  const ranked = recommendEvents(today, prefs, center, { ...scan, events })
  assert.equal(ranked.near[0].status, 'Apply now')
  assert.equal(ranked.near[1].miles, 20)
  assert.equal(ranked.stretch.length, 3)
  assert.ok(ranked.stretch.every(e => e.miles === 95 && /Attendance unknown/.test(e.why) && /unknown/.test(e.fee)))
  assert.deepEqual(recommendEvents(today, { ...prefs, stretch: null }, center, { ...scan, events }).stretch, [])
  const pa = recommendEvents(today, { ...prefs, zip: '15845', stretch: 150 }, { lat: 41.49, lon: -78.68 })
  assert.ok(pa.stretch.some(e => e.why.includes('2,831')))
  assert.ok(!pa.stretch.some(e => e.status === 'Closed' || e.status === 'Pending'))
  assert.ok(!pa.near.some(e => e.status === 'Closed'))
})

test('monthly queue supports unscanned locations and retains the wide search without dropping inner pages', async () => {
  const radii: string[] = []
  const wide = await scanEvents(prefs.zip, today, async url => {
    radii.push(new URL(url).searchParams.get('radius')!)
    return { query: { origin: { ...center, zip: prefs.zip }, timeZone: 'America/Chicago' }, events: [] }
  }, 200)
  assert.equal(wide.timezone, 'America/Chicago')
  assert.equal(radii.filter(r => r === '200').length, 12)
  assert.equal(radii.filter(r => r === '50').length, 12)
  const jobs = [{ zip: prefs.zip, radius: 200 }, wide]
  const result = await runBatch(async () => jobs.shift(), async (zip, expand) => {
    assert.equal(zip, prefs.zip)
    assert.equal(expand, true)
    return { ...wide }
  }, async () => {})
  assert.deepEqual(result, { updated: 2, failed: 0 })
})
