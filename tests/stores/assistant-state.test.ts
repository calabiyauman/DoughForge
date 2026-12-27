import assert from 'node:assert/strict'
import test from 'node:test'
import { FakeMongo } from '../helpers/FakeMongo'
import { MemoryAssistantState } from '@/lib/assistant/memoryState'
import { createAssistantState, ensureAssistantIndexes, extendEarlyAudits } from '@/lib/assistant/mongo'
import { auditRecord, newThread, ownerOf, type AssistantState, type TurnResult } from '@/lib/assistant/state'
import type { Proposal } from '@/lib/assistant/tools'
import { MemoryWorkspaceStore } from '@/lib/workspace/memoryStore'
import { MongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { KAY_AND_ROSE_PILOT_FIXTURE } from '@/lib/workspace/pilotFixture'
import { exportBakeryBackup, restoreBakeryFromBackup } from '@/lib/workspace/service'
import type { WorkspaceStore } from '@/lib/workspace/store'
import { TENANT_COLLECTIONS } from '@/lib/workspace/tenantCollections'
import type { Membership } from '@/lib/workspace/types'

const now = '2026-05-01T00:00:00.000Z'
const proposal: Proposal = { kind: 'propose_ingredient', preview: 'Private preview', args: { name: 'Private' }, revision: 'r', summary: 'Add an ingredient', targetId: null }
const tokens = { inputTokens: 10, cachedInputTokens: 4, outputTokens: 5 }

type Setup = { store: WorkspaceStore; state: (cap: number, budgetUsd?: number) => AssistantState; records: () => Array<{ bakeryId: string }> }
const setups: Array<[string, () => Setup]> = [
  ['memory', () => {
    const store = new MemoryWorkspaceStore()
    const states: MemoryAssistantState[] = []
    return {
      store,
      state: (cap, budgetUsd) => {
        const state = new MemoryAssistantState(store, cap, budgetUsd)
        states.push(state)
        return state
      },
      records: () => states.flatMap(({ rows, audit, usage }) => [...rows.values(), ...audit.values(), ...usage.values()]),
    }
  }],
  ['Mongo (fake)', () => {
    const mongo = new FakeMongo()
    return {
      store: new MongoWorkspaceStore(mongo.db), state: (cap, budgetUsd) => createAssistantState(mongo.db, cap, budgetUsd),
      records: () => ['assistantThreads', 'assistantAudit', 'assistantUsage'].flatMap(name => mongo.collection(name).docs) as Array<{ bakeryId: string }>,
    }
  }],
]

function member(bakeryId: string, userId: string): Membership {
  return { id: `${bakeryId}-${userId}`, bakeryId, userId, role: 'manager', createdAt: now }
}

for (const [name, create] of setups) {
  test(`${name}: the bakery cap is shared and exact when members send at once, and other bakeries are unaffected`, async () => {
    const state = create().state(10)
    const turns = await Promise.all(Array.from({ length: 15 }, (_, index) => state.takeTurn(ownerOf(member('first', `user-${index % 3}`)))))
    const count = (result: TurnResult) => turns.filter(turn => turn === result).length
    assert.deepEqual([count('ok'), count('bakery-day')], [10, 5])
    assert.equal(await state.takeTurn(ownerOf(member('second', 'user-0'))), 'ok')
    assert.equal(await create().state(0).takeTurn(ownerOf(member('first', 'user-0'))), 'bakery-day')
  })

  test(`${name}: member limits still apply, and blocked members don’t use up the bakery's messages`, async () => {
    const state = create().state(9)
    const busy = ownerOf(member('first', 'busy'))
    const turns = []
    for (let index = 0; index < 12; index++) turns.push(await state.takeTurn(busy))
    assert.deepEqual(turns, [...Array(8).fill('ok'), ...Array(4).fill('member-window')])
    assert.equal(await state.takeTurn(ownerOf(member('first', 'colleague'))), 'ok')
    assert.equal(await state.takeTurn(ownerOf(member('first', 'colleague'))), 'bakery-day')
  })

  test(`${name}: deleting or restoring a bakery clears its assistant records and nobody else's`, async () => {
    const setup = create()
    const { store, records } = setup
    const state = setup.state(10)
    const actors = ['first', 'second'].map(userId => ({ userId, name: '', email: `${userId}@example.test` }))
    const tenants = [
      await store.createBakeryWithOwner('first', KAY_AND_ROSE_PILOT_FIXTURE, now),
      await store.createBakeryWithOwner('second', { ...KAY_AND_ROSE_PILOT_FIXTURE, name: 'Other' }, now),
    ]
    const fill = async () => {
      for (const [index, { membership }] of tenants.entries()) {
        const thread = newThread(ownerOf(membership))
        await state.create(thread)
        const record = auditRecord(membership, `decision-${index}-${thread._id}`, proposal, 'confirming')
        await state.openAudit(record)
        await assert.rejects(state.openAudit(record))
        await state.closeAudit({ ...record, bakeryId: 'someone-else' }, 'confirmed')
        await state.addUsage(membership.bakeryId, tokens)
      }
    }
    const owned = (bakeryId: string) => records().filter(record => record.bakeryId === bakeryId).length
    const [first, second] = tenants.map(tenant => tenant.bakery)
    await fill()
    assert.doesNotMatch(JSON.stringify(records()), /Private/)
    assert.ok(!JSON.stringify(records()).includes('"outcome":"confirmed"'))
    assert.deepEqual([owned(first.id), owned(second.id)], [3, 3])
    const backup = JSON.parse(JSON.stringify(await exportBakeryBackup(store, actors[0])))
    assert.doesNotMatch(JSON.stringify(backup), /propose_ingredient|inputTokens/)
    await restoreBakeryFromBackup(store, actors[0], { dryRun: false, confirm: first.storefront.slug, export: backup })
    assert.deepEqual([owned(first.id), owned(second.id)], [0, 3])
    await store.deleteBakeryTenant(second.id)
    assert.equal(records().length, 0)
  })

  test(`${name}: the monthly budget stops new messages for that bakery until the next UTC month`, async context => {
    context.mock.timers.enable({ apis: ['Date'], now: new Date('2027-01-30T12:00:00Z') })
    const state = create().state(100, 0.01)
    const [first, second] = ['first', 'second'].map(id => ownerOf(member(id, 'user')))
    // $0.004 a call: 8,000 output tokens. Spread over two days of the same month.
    const spend = () => state.addUsage('first', { inputTokens: 0, cachedInputTokens: 0, outputTokens: 8_000 })
    await spend()
    context.mock.timers.setTime(Date.parse('2027-01-31T23:00:00Z'))
    await spend()
    assert.equal(await state.takeTurn(first), 'ok')
    await Promise.all([spend(), spend()]) // Answers already under way can go over.
    assert.equal(await state.takeTurn(first), 'bakery-month')
    assert.equal(await state.takeTurn(second), 'ok')
    context.mock.timers.setTime(Date.parse('2027-02-01T00:00:00Z'))
    assert.equal(await state.takeTurn(first), 'ok')
    assert.equal(await create().state(100, 0).takeTurn(first), 'bakery-month')
  })

  test(`${name}: simultaneous token counts add up`, async () => {
    const setup = create()
    const state = setup.state(10)
    await state.addUsage('first', tokens)
    await Promise.all(Array.from({ length: 4 }, () => state.addUsage('first', tokens)))
    const [row] = setup.records() as unknown as Array<{ calls: number; costNanos: number; inputTokens: number; outputTokens: number }>
    assert.deepEqual([setup.records().length, row.calls, row.inputTokens, row.outputTokens, row.costNanos], [1, 5, 50, 25, 5 * (6 * 125 + 4 * 10 + 5 * 500)])
  })
}

test('decisions saved under the earlier 12-month setting are extended to 24, once', async () => {
  const mongo = new FakeMongo()
  const state = createAssistantState(mongo.db, 10)
  const early = auditRecord(member('first', 'a'), 'early', proposal, 'confirmed')
  Object.assign(early, { createdAt: new Date('2026-12-26T12:00:00Z'), expiresAt: new Date('2027-12-26T12:00:00Z') })
  const current = auditRecord(member('first', 'a'), 'current', proposal, 'confirmed')
  for (const record of [early, current]) await state.openAudit(record)
  for (let run = 0; run < 2; run++) await extendEarlyAudits(mongo.db)
  assert.deepEqual(mongo.collection('assistantAudit').docs.map(row => row.expiresAt), [new Date('2028-12-26T12:00:00Z'), current.expiresAt])
})

test('every assistant collection expires on its own and is on the shared cleanup list', async () => {
  const created: Array<[string, unknown, unknown]> = []
  const mongo = new FakeMongo()
  const collection = mongo.collection.bind(mongo)
  mongo.collection = name => {
    const found = collection(name)
    found.createIndex = async (keys, options) => { created.push([name, keys, options]); return '' }
    return found
  }
  await ensureAssistantIndexes(mongo.db)
  const names = [...new Set(created.map(([name]) => name))]
  assert.deepEqual(names, ['assistantThreads', 'assistantLimits', 'assistantAudit', 'assistantUsage'])
  for (const name of names) {
    assert.ok((TENANT_COLLECTIONS as readonly string[]).includes(name))
    assert.ok(created.some(([entry, keys, options]) => entry === name && JSON.stringify([keys, options]) === '[{"expiresAt":1},{"expireAfterSeconds":0}]'))
  }
})
