import assert from 'node:assert/strict'
import test from 'node:test'
import type { Db } from 'mongodb'
import { bakerySpecialties, specialtyStore } from '../lib/bakery-specialties/service'
import { holidayReadings, holidays } from '../lib/trends/planner'
import { TREND_TOPICS } from '../lib/trends/topics'
import { WorkspaceAuthError, WorkspaceForbiddenError, WorkspaceValidationError } from '../lib/workspace/errors'
import { MemoryWorkspaceStore } from '../lib/workspace/memoryStore'
import { KAY_AND_ROSE_PILOT_FIXTURE } from '../lib/workspace/pilotFixture'
import { productNames, recommend, unrestricted, validateSpecialties } from '../public/bakery-specialties/preferences.js'

const focus = { categories: ['Cookies'], items: ['Bagels'], focusOnly: true }

test('all topics by default, focused union of products and categories, reversible Show all', () => {
  assert.equal(recommend(TREND_TOPICS, unrestricted()).rows, TREND_TOPICS)
  assert.deepEqual(validateSpecialties({ ...unrestricted(), focusOnly: true }), unrestricted())
  const result = recommend(TREND_TOPICS, focus)
  assert.deepEqual(result.rows.map(r => r.name), ['Chocolate chip cookies', 'Bagels', 'Macarons', 'Gingerbread'])
  assert.equal(recommend(TREND_TOPICS, focus, true).rows, TREND_TOPICS)
  const broader = recommend(TREND_TOPICS, { ...focus, focusOnly: false })
  assert.deepEqual(broader.rows, [...result.rows, ...TREND_TOPICS.filter(row => !result.rows.includes(row))])
  assert.equal(broader.rows[0], TREND_TOPICS[3])
  assert.equal(TREND_TOPICS[0].name, 'Cinnamon rolls')
})

test('custom names are bounded, deduplicated and exact; absent topics never create readings', () => {
  const prefs = validateSpecialties({ categories: [], items: [' KaKé   knots ', 'kaké knots', 'bagel', 'BAGELS'], focusOnly: true })
  assert.deepEqual(prefs.items, ['kaké knots', 'Bagels'])
  const rows = [{ name: 'Wedding cake' }, { name: 'KAKÉ knots', views: null }]
  assert.deepEqual(recommend(rows, prefs).rows, [rows[1]])
  const noMatch = recommend(rows, { ...prefs, items: ['Cake'] })
  assert.deepEqual(noMatch.rows, [])
  assert.match(noMatch.note, /No matching topics/)
  assert.deepEqual(recommend(rows, focus).rows, [])
  for (const patch of [{ items: ['<img>'] }, { items: ['\n'] }, { items: [12] }, { items: ['a'.repeat(81)] },
    { categories: ['Invalid'] }, { items: Array.from({ length: 21 }, (_, i) => 'custom' + i) },
    { focusOnly: 'false' }, { bakeryId: 'foreign' }]) {
    assert.throws(() => validateSpecialties({ ...focus, ...patch }))
  }
})

test('preset mapping covers Radar and real holiday topics even when source data is unavailable', async () => {
  for (const { name, category } of TREND_TOPICS) {
    assert.ok(productNames.includes(name))
    assert.equal(recommend([{ name }], { categories: [category], items: [], focusOnly: true }).rows.length, 1)
  }
  for (const holiday of holidays) {
    const report = await holidayReadings(holiday, new Date('2026-12-26T12:00Z'), async () => null)
    for (const row of report.rows) assert.ok(productNames.includes(row.name), row.name)
    if (holiday.id === 'thanksgiving') {
      const pies = recommend(report.rows, { categories: ['Pies'], items: [], focusOnly: true })
      assert.deepEqual(pies.rows.map(row => row.name), ['Pumpkin pie', 'Apple pie', 'Pecan pie'])
      assert.ok(pies.rows.every(row => row.values.every(value => value === null)))
    }
  }
})

test('tenant access, roles, stale revisions, independent saves, and private projection', async () => {
  const workspace = new MemoryWorkspaceStore()
  const owner = { userId: 'owner', name: 'Test', email: 'owner@example.test' }
  const other = { ...owner, userId: 'other' }
  const { bakery, membership } = await workspace.createBakeryWithOwner(owner.userId, KAY_AND_ROSE_PILOT_FIXTURE, '2026-12-26')
  const second = await workspace.createBakeryWithOwner(other.userId, KAY_AND_ROSE_PILOT_FIXTURE, '2026-12-26')
  const docs = new Map([bakery, second.bakery].map(b => [b.id, { ...b, businessSettings: { revision: 7 } }]))
  let revision = 0
  const db = { collection: (name: string) => {
    assert.equal(name, 'bakeries')
    return {
      findOne: async ({ id }: { id: string }, options: object) => {
        assert.deepEqual(options, { projection: { bakerySpecialties: 1 } })
        return docs.get(id)
      },
      updateOne: async (filter: Record<string, unknown>, update: { $set: object }) => {
        assert.equal(filter.id, bakery.id)
        assert.deepEqual(Object.keys(update.$set), ['bakerySpecialties'])
        const expected = filter['bakerySpecialties.revision']
        if (revision && expected !== revision) return { matchedCount: 0 }
        if (!revision) assert.deepEqual(expected, { $exists: false })
        Object.assign(docs.get(bakery.id)!, update.$set)
        revision++
        return { matchedCount: 1 }
      },
    }
  } } as unknown as Db
  const settings = specialtyStore(db)
  const body = { bakeryId: bakery.id, revision: 0, preferences: focus }
  await assert.rejects(bakerySpecialties(workspace, settings, null), WorkspaceAuthError)
  await assert.rejects(bakerySpecialties(workspace, settings, other, { body }), WorkspaceForbiddenError)
  await assert.rejects(bakerySpecialties(workspace, settings, owner, { body: { ...body, extra: true } }), WorkspaceValidationError)
  const employee = {
    getBakery: workspace.getBakery.bind(workspace),
    findMembershipsByUser: async () => [{ ...membership, role: 'employee' as const }],
  }
  await assert.rejects(bakerySpecialties(employee, settings, owner, { body }), WorkspaceForbiddenError)
  await assert.rejects(bakerySpecialties(employee, settings, other), WorkspaceForbiddenError)
  assert.equal(revision, 0)
  const saved = await bakerySpecialties(workspace, settings, owner, { body })
  assert.equal(saved.revision, 1)
  const read = await bakerySpecialties(employee, settings, owner)
  assert.deepEqual(read.preferences, focus)
  assert.equal(read.editable, false)
  assert.deepEqual((await bakerySpecialties(workspace, settings, other)).preferences, unrestricted())
  await assert.rejects(bakerySpecialties(workspace, settings, owner, { body }), { status: 409 })
  assert.ok(!('businessSettings' in read))
  assert.equal(docs.get(bakery.id)?.businessSettings.revision, 7)
  await bakerySpecialties(workspace, settings, owner, { body: { ...body, revision: 1, preferences: unrestricted() } })
  assert.deepEqual((await bakerySpecialties(workspace, settings, owner)).preferences, unrestricted())
})
