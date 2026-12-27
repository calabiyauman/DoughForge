import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import type { Db } from 'mongodb'
import { loadSettings, readSettingsRequest, saveSettings } from '../lib/business-settings/service'
import { settingsStore, type BusinessSettings } from '../lib/business-settings/store'
import { WorkspaceAuthError, WorkspaceForbiddenError, WorkspaceNotFoundError, WorkspaceValidationError } from '../lib/workspace/errors'
import { MemoryWorkspaceStore } from '../lib/workspace/memoryStore'
import { KAY_AND_ROSE_PILOT_FIXTURE } from '../lib/workspace/pilotFixture'
import { previewProfile, maxBytes } from '../public/business-settings/import.js'
import { normalizeField, validateProfile } from '../public/business-settings/profile.js'

test('Google Business Profile extracts nested contact, hours, address and category instead of a resource ID', () => {
  const rows = previewProfile(JSON.stringify({
    name: 'locations/123', title: 'Apple Bakery', phoneNumbers: { primaryPhone: '+1 (555) 123-4567' },
    profile: { description: 'Small batches' }, categories: { primaryCategory: { displayName: 'Bakery' } },
    storefrontAddress: { addressLines: ['1 Fake St'], locality: 'Example', administrativeArea: 'NY' },
    regularHours: { periods: [{ openDay: 'MONDAY', openTime: { hours: 9 }, closeTime: { hours: 17, minutes: 30 } }] },
    metadata: { mapsUri: 'https://maps.google.com/?cid=123&tracking=secret' },
    websiteUri: 'example.com', followers: [{ email: 'private@example.com' }],
  }), 'Google Business Profile', { name: 'My bakery' })
  assert.deepEqual(Object.fromEntries(rows.map(r => [r.key, r.value])), {
    name: 'Apple Bakery', phone: '+15551234567', about: 'Small batches', category: 'Bakery',
    address: '1 Fake St, Example, NY', hours: 'Mon 09:00–17:30', google: 'https://maps.google.com/?cid=123',
    website: 'https://example.com/',
  })
  assert.equal(rows[0].conflict, true)
  assert.equal(rows[0].current, 'My bakery')
  assert.ok(rows.every(row => row.source === 'Google Business Profile'))
})

test('handles, provider exports, and labeled page excerpts yield reviewable candidates only', () => {
  const instagram = previewProfile(JSON.stringify({ profile_user: [{ string_map_data: {
    Username: { value: 'Loaves' }, Bio: { value: 'Organic rye' }, Website: { value: 'https://www.instagram.com/loaves/' },
  } }] }), 'Instagram')
  assert.deepEqual(instagram.map(r => r.value), ['https://instagram.com/Loaves', 'Organic rye'])
  const tiktok = previewProfile(JSON.stringify({ Profile: { 'Profile Information': { ProfileMap: {
    userName: 'loaves', bioDescription: 'Fresh bread', password: 'never',
  } } } }), 'TikTok')
  assert.deepEqual(tiktok.map(r => r.value), ['https://tiktok.com/@loaves', 'Fresh bread'])
  const facebook = previewProfile(JSON.stringify({ page_info: {
    name: 'Cake Box', emails: ['orders@example.com'], hours: { mon_1_open: '09:00', mon_1_close: '14:00' },
    link: 'https://facebook.com/profile.php?id=123&ref=tracking',
  } }), 'Facebook')
  assert.deepEqual(facebook.map(r => r.value), ['Cake Box', 'orders@example.com', 'Mon 09:00–14:00', 'https://facebook.com/profile.php?id=123'])
  const pins = previewProfile('@Loaves\nAbout: Seasonal cakes\nemail: SALES@EXAMPLE.COM\nPhone: (555) 123-4567\n5551234567\nMon 9–5\nOrders: DM to reserve', 'Pinterest', { email: 'sales@example.com' })
  assert.deepEqual(pins.map(r => r.value), ['https://pinterest.com/Loaves', 'Seasonal cakes', '5551234567', 'DM to reserve', 'Mon 9–5'])
})

test('vCard, HTML metadata and JSON-LD never execute markup or include unrecognized data', () => {
  const card = previewProfile('BEGIN:VCARD\r\nFN:Flour House\r\nTEL;TYPE=WORK:tel:+15551234567\r\nADR;TYPE=WORK:;;1 St;Town;NY;;\r\nURL:flour.example\r\nEND:VCARD', 'Website / other')
  assert.deepEqual(card.map(r => r.value), ['Flour House', '+15551234567', '1 St, Town, NY', 'https://flour.example/'])
  assert.ok(card.every(r => r.source === 'vCard'))
  const html = `<meta content="A &amp; B" property="og:title"><meta name="description" content="Buns">
    <script type="application/ld+json">{"@type":"Bakery","sameAs":["https://www.instagram.com/buns/?x=y","https://pinterest.com/buns"],"openingHours":["Mo 8-5","Tu 9-4"]}</script>
    <script>alert("private@example.com")</script><img src="http://invalid.local/">`
  const rows = previewProfile(html, 'Website / other')
  assert.deepEqual(rows.map(r => r.value), ['A & B', 'Buns', 'https://www.instagram.com/buns/', 'https://pinterest.com/buns', 'Mo 8-5\nTu 9-4'])
  assert.throws(() => previewProfile('BEGIN:VCARD\nBEGIN:VCARD', 'vCard'))
  assert.throws(() => previewProfile('{oops', 'Instagram'))
  assert.throws(() => previewProfile('é'.repeat(maxBytes), 'TikTok'))
})

test('server and browser share plain text, source and public URL constraints', () => {
  for (const value of ['javascript:alert(1)', 'data:text/html,test', 'http://bad.example', 'https://127.1/', 'https://[::1]/', 'https://example.internal/', 'https://user:pass@example.com']) {
    assert.throws(() => normalizeField('website', value))
  }
  assert.throws(() => normalizeField('facebook', 'https://facebook.com.example.com/me'))
  assert.throws(() => normalizeField('about', '<img src=x>'))
  assert.throws(() => normalizeField('about', 'access_token=not-a-token'))
  assert.throws(() => validateProfile({ values: { name: 'Buns', followers: [] }, sources: {} }))
  assert.throws(() => validateProfile({ values: { name: 'Buns' }, sources: { name: 'private' } }))
  assert.equal(normalizeField('website', 'example.com/order?tracking=abc#frag'), 'https://example.com/order')
})

test('authenticated writes accept only small JSON, including when the length header is missing', async () => {
  const request = (body: string, type = 'application/json') => new Request('https://example.com', { method: 'PUT', headers: { 'Content-Type': type }, body })
  assert.deepEqual(await readSettingsRequest(request('{"revision":1}')), { revision: 1 })
  await assert.rejects(readSettingsRequest(request('{"x":1}', 'text/plain')), WorkspaceValidationError)
  await assert.rejects(readSettingsRequest(request('{')), WorkspaceValidationError)
  await assert.rejects(readSettingsRequest(request(' '.repeat(32769))), WorkspaceValidationError)
})

test('owner/manager access, optimistic updates, privacy isolation, preservation and tenant deletion', async () => {
  const owner = { userId: 'owner', name: 'Owner', email: 'owner@example.com' }
  const workspace = new MemoryWorkspaceStore()
  const { bakery } = await workspace.createBakeryWithOwner('owner', KAY_AND_ROSE_PILOT_FIXTURE, new Date().toISOString())
  const other = await workspace.createBakeryWithOwner('other', KAY_AND_ROSE_PILOT_FIXTURE, new Date().toISOString())
  for (const role of ['manager', 'employee'] as const) {
    workspace.seedMembership({ id: role, role, bakeryId: bakery.id, userId: role, createdAt: bakery.createdAt })
  }
  // Exercise settings queries against an isolated document double without loading a Mongo client.
  const docs = new Map<string, typeof bakery & { businessSettings?: BusinessSettings }>([[bakery.id, bakery], [other.bakery.id, other.bakery]])
  const db = { collection: (collection: string) => ({
    findOne: async ({ id }: { id: string }) => docs.get(id),
    updateOne: async (filter: { id: string; 'businessSettings.revision': unknown }, update: { $set: { businessSettings: BusinessSettings } }) => {
      assert.equal(collection, 'bakeries')
      assert.deepEqual(Object.keys(update.$set), ['businessSettings'])
      const record = docs.get(filter.id)
      const expected = filter['businessSettings.revision']
      if (!record || (typeof expected === 'number' ? record.businessSettings?.revision !== expected : !!record.businessSettings)) return { matchedCount: 0 }
      docs.set(filter.id, { ...record, ...update.$set })
      return { matchedCount: 1 }
    },
  }) } as unknown as Db
  const profiles = settingsStore(db)
  const initial = await loadSettings(workspace, profiles, owner)
  assert.equal(initial.profile.values.name, bakery.name)
  assert.equal(initial.revision, 0)
  const body = { ...initial, profile: { values: { name: 'Private Bakery', email: 'sales@example.com' }, sources: { name: 'Pinterest' } } }
  const employee = { ...owner, userId: 'employee' }
  await assert.rejects(loadSettings(workspace, profiles, null), WorkspaceAuthError)
  await assert.rejects(loadSettings(workspace, profiles, employee), WorkspaceForbiddenError)
  await assert.rejects(saveSettings(workspace, profiles, employee, body), WorkspaceForbiddenError)
  await assert.rejects(saveSettings(workspace, profiles, { ...owner, userId: 'other' }, body), WorkspaceForbiddenError)
  await assert.rejects(saveSettings(workspace, profiles, owner, { ...body, raw: 'discard' }), WorkspaceValidationError)
  await assert.rejects(saveSettings(workspace, profiles, owner, { ...body, profile: { ...body.profile, file: 'discard' } }), WorkspaceValidationError)
  const saved = await saveSettings(workspace, profiles, owner, body)
  await assert.rejects(saveSettings(workspace, profiles, owner, body), { status: 409 })
  assert.deepEqual(await profiles.read(bakery.id), saved)
  assert.equal(await profiles.read(other.bakery.id), null)
  const manager = { ...owner, userId: 'manager' }
  const latest = await loadSettings(workspace, profiles, manager)
  assert.deepEqual(latest.profile, body.profile)
  assert.equal((await saveSettings(workspace, profiles, manager, latest)).revision, 2)
  assert.equal(docs.get(bakery.id)?.name, bakery.name)
  docs.delete(bakery.id)
  await assert.rejects(profiles.read(bakery.id), WorkspaceNotFoundError)
  await assert.rejects(profiles.write(bakery.id, 0, body.profile), { status: 409 })
  assert.ok(docs.has(other.bakery.id))
})

test('private settings stay out of general snapshots and follow authorized export and tenant deletion', () => {
  const store = readFileSync(path.join(__dirname, '../lib/workspace/mongoStore.ts'), 'utf8')
  const route = readFileSync(path.join(__dirname, '../app/api/workspace/export/route.ts'), 'utf8')
  assert.ok(/businessSettings: _privateSettings,[^}]*\.\.\.bakery/.test(store))
  assert.ok(/collection\('bakeries'\)\.deleteOne\(\{ id: bakeryId \}\)/.test(store))
  assert.ok(/await exportBakeryBackup[\s\S]*\.read\(backup\.bakery\.id\)[\s\S]*\.\.\.backup,[^}]*businessSettings/.test(route))
})
