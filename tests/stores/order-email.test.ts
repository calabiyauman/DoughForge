import assert from 'node:assert/strict'
import test from 'node:test'
import { bakeryFor, order, product, setRole } from '../helpers/assistantFixture'
import { FakeMongo } from '../helpers/FakeMongo'
import { MemoryEmailLog, type OrderEmailLog } from '@/lib/orderEmail/log'
import { mongoEmailLog } from '@/lib/orderEmail/mongo'
import type { EmailMessage, SendResult } from '@/lib/orderEmail/resend'
import { changeOrderStatus, listOrderEmails, previewOrderEmail, sendOrderEmail, type OrderEmails } from '@/lib/orderEmail/service'
import type { EmailKind, OrderEmailRecord } from '@/lib/orderEmail/types'
import { WorkspaceForbiddenError, WorkspaceNotFoundError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { MemoryWorkspaceStore } from '@/lib/workspace/memoryStore'
import { MongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { exportBakeryBackup, restoreBakeryFromBackup } from '@/lib/workspace/service'
import type { WorkspaceStore } from '@/lib/workspace/store'
import type { ShopRequest } from '@/lib/workspace/types'

type Backend = { store: WorkspaceStore; log: OrderEmailLog; rows: () => OrderEmailRecord[]; age: (id: string) => void }
const old = new Date(Date.now() - 600_000)
const backends: Array<[string, () => Backend]> = [
  ['memory', () => {
    const store = new MemoryWorkspaceStore()
    const log = new MemoryEmailLog(store)
    return { store, log, rows: () => [...log.rows.values()], age: id => { log.rows.get(id)!.updatedAt = old } }
  }],
  ['Mongo (fake)', () => {
    const mongo = new FakeMongo()
    const rows = () => mongo.collection('orderEmails').docs as unknown as OrderEmailRecord[]
    return { store: new MongoWorkspaceStore(mongo.db), log: mongoEmailLog(mongo.db), rows, age: id => { rows().find(row => row._id === id)!.updatedAt = old } }
  }],
]

async function setup(backend: Backend, dailyLimit = 10) {
  const { store, log } = backend
  const base = await bakeryFor(store)
  const { bakery, actor } = base
  const item = await store.createCatalogItem(bakery.id, product(), '2026-05-01T00:00:00.000Z')
  const sent: EmailMessage[] = []
  let respond = async (): Promise<SendResult> => ({ state: 'sent', messageId: `msg-${sent.length}` })
  const emails: OrderEmails = {
    channel: { from: 'orders@example.test', dailyLimit, provider: { send: message => { sent.push(message); return respond() } } },
    log, contactEmail: async () => 'hello@example.test',
  }
  const add = async (id: string, changes: Partial<ShopRequest> = {}) => {
    await store.createRequest(order(bakery.id, item.id, { id, ...changes }))
  }
  const review = async (orderId: string, kind: EmailKind) => {
    const preview = await previewOrderEmail(store, actor, emails, { orderId, kind })
    assert.ok(preview.available)
    return preview.fingerprint
  }
  const change = (orderId: string, status: EmailKind, fingerprint?: unknown) =>
    changeOrderStatus(store, actor, async () => emails, orderId, status, { fingerprint })
  const resend = async (orderId: string, kind: EmailKind, acceptDuplicate = false) =>
    sendOrderEmail(store, actor, emails, { orderId, kind }, { fingerprint: await review(orderId, kind), acceptDuplicate })
  return {
    ...base, ...backend, emails, sent, add, review, change, resend,
    status: async (id: string) => (await store.getRequest(id))?.status,
    reply: (next: () => Promise<SendResult>) => { respond = next },
  }
}

for (const [name, create] of backends) {
  test(`${name}: nothing is sent without a reviewed email, and a reviewed one goes only to the saved order`, async () => {
    const { add, change, review, status, sent, rows, bakery } = await setup(create())
    await add('order-1')
    await add('order-2')
    assert.equal((await change('order-1', 'confirmed')).email, null)
    assert.deepEqual([await status('order-1'), sent.length, rows().length], ['confirmed', 0, 0])
    const { email } = await change('order-2', 'confirmed', await review('order-2', 'confirmed'))
    assert.deepEqual(email, { state: 'sent', message: 'Email sent.' })
    assert.deepEqual([sent.length, sent[0].to, sent[0].replyTo], [1, 'buyer@example.test', 'hello@example.test'])
    assert.match(sent[0].idempotencyKey, new RegExp(`^order-email/${bakery.id}:order-2:confirmed/1/`))
    assert.ok(sent[0].idempotencyKey.length <= 256)
    assert.deepEqual(rows().map(row => [row.state, row.messageId, row.orderId]), [['sent', 'msg-1', 'order-2']])
    assert.doesNotMatch(JSON.stringify(rows()), /example\.test|Robin|Bun|Little/)
  })

  test(`${name}: an email that changed since the review stops the whole change`, async () => {
    const { add, change, review, status, sent, emails } = await setup(create())
    await add('order-1')
    const fingerprint = await review('order-1', 'confirmed')
    emails.contactEmail = async () => 'someone-else@example.test'
    for (const value of [fingerprint, 'f'.repeat(64), '', null, { $ne: '' }]) await assert.rejects(change('order-1', 'confirmed', value), WorkspaceValidationError)
    emails.channel = null
    await assert.rejects(change('order-1', 'confirmed', fingerprint), WorkspaceValidationError)
    assert.deepEqual([await status('order-1'), sent.length], ['requested', 0])
  })

  test(`${name}: with email off or no valid address the order still changes and the reason is plain`, async () => {
    const { add, change, status, sent, emails, store, actor } = await setup(create())
    await add('order-1', { email: 'nobody' })
    const preview = () => previewOrderEmail(store, actor, emails, { orderId: 'order-1', kind: 'confirmed' })
    assert.deepEqual(await preview(), { available: false, message: 'No email will be sent. This order has no valid email address.' })
    emails.channel = null
    assert.deepEqual(await preview(), { available: false, message: 'No email will be sent. Order emails are turned off.' })
    await change('order-1', 'confirmed')
    assert.deepEqual([await status('order-1'), sent.length], ['confirmed', 0])
  })

  test(`${name}: people confirming at once send one email`, async () => {
    const { add, change, review, resend, sent, rows } = await setup(create())
    await add('order-1')
    const fingerprint = await review('order-1', 'confirmed')
    const results = await Promise.allSettled(Array.from({ length: 4 }, () => change('order-1', 'confirmed', fingerprint)))
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1)
    assert.deepEqual([sent.length, rows().length], [1, 1])
    await add('order-2', { status: 'confirmed' })
    await Promise.allSettled(Array.from({ length: 4 }, () => resend('order-2', 'confirmed')))
    assert.equal(sent.length, 2)
  })

  test(`${name}: a failed email keeps the order change and can be sent again; a sent one can't`, async () => {
    const { add, change, review, resend, status, sent, reply, emails, bakery } = await setup(create())
    await add('order-1', { status: 'confirmed' })
    reply(async () => ({ state: 'failed', failure: 'rejected' }))
    const { email } = await change('order-1', 'ready', await review('order-1', 'ready'))
    assert.deepEqual([email?.state, await status('order-1')], ['failed', 'ready'])
    assert.match((await listOrderEmails(emails, bakery.id))['order-1:ready'].message, /didn’t accept/)
    reply(async () => ({ state: 'sent', messageId: 'later' }))
    assert.equal((await resend('order-1', 'ready')).state, 'sent')
    assert.notEqual(sent[0].idempotencyKey, sent[1].idempotencyKey)
    await assert.rejects(resend('order-1', 'ready', true), WorkspaceValidationError)
    assert.equal(sent.length, 2)
  })

  test(`${name}: a timeout is unknown, waits for a person, and keeps the same idempotency key`, async () => {
    const { add, change, review, resend, status, sent, reply } = await setup(create())
    await add('order-1', { status: 'confirmed' })
    reply(async () => { throw new Error('socket closed') })
    assert.equal((await change('order-1', 'ready', await review('order-1', 'ready'))).email?.state, 'unknown')
    assert.deepEqual([await status('order-1'), sent.length], ['ready', 1])
    await assert.rejects(resend('order-1', 'ready'), /may or may not have been sent/)
    reply(async () => ({ state: 'sent', messageId: 'later' }))
    assert.equal((await resend('order-1', 'ready', true)).state, 'sent')
    assert.equal(sent[0].idempotencyKey, sent[1].idempotencyKey)
  })

  test(`${name}: a try that stopped partway is only retried by a person, and can't overwrite the newer try`, async () => {
    const { add, change, review, resend, sent, reply, rows, age } = await setup(create())
    await add('order-1', { status: 'confirmed' })
    let finish = (_: SendResult) => {}
    reply(() => new Promise(resolve => { finish = resolve }))
    const first = change('order-1', 'ready', await review('order-1', 'ready'))
    while (!sent.length) await new Promise(resolve => setTimeout(resolve, 1))
    await assert.rejects(resend('order-1', 'ready', true), /already being sent/)
    age(rows()[0]._id)
    await assert.rejects(resend('order-1', 'ready'), /may or may not/)
    reply(async () => ({ state: 'sent', messageId: 'second' }))
    await resend('order-1', 'ready', true)
    finish({ state: 'failed', failure: 'busy' })
    await first
    assert.deepEqual([rows()[0].state, rows()[0].messageId, rows()[0].attempt], ['sent', 'second', 2])
  })

  test(`${name}: an email problem never undoes or hides the saved order`, async () => {
    const { add, change, review, status, sent, emails } = await setup(create())
    await add('order-1')
    const fingerprint = await review('order-1', 'confirmed')
    emails.log = { ...emails.log, claim: async () => { throw new Error('database unavailable') } }
    const { request, email } = await change('order-1', 'confirmed', fingerprint)
    assert.deepEqual([request.status, await status('order-1'), email?.state, sent.length], ['confirmed', 'confirmed', 'failed', 0])
  })

  test(`${name}: the daily limit is per bakery and exact when orders are confirmed at once`, async () => {
    const { add, change, review, sent, store, log, emails } = await setup(create(), 3)
    const ids = ['a', 'b', 'c', 'd', 'e']
    for (const id of ids) await add(id)
    const results = await Promise.all(ids.map(async id => (await change(id, 'confirmed', await review(id, 'confirmed'))).email))
    assert.deepEqual([sent.length, results.filter(result => /limit/.test(result?.message ?? '')).length], [3, 2])
    const other = await bakeryFor(store, 'other')
    assert.equal(await log.takeSend(other.bakery.id, emails.channel!.dailyLimit), true)
  })

  test(`${name}: employees may send the ready email only, and other bakeries reach nothing`, async () => {
    const { add, change, review, status, sent, store, emails, membership, actor } = await setup(create())
    await add('order-1', { status: 'confirmed' })
    await add('order-2')
    const confirmPrint = await review('order-2', 'confirmed')
    const other = await bakeryFor(store, 'other')
    await assert.rejects(previewOrderEmail(store, other.actor, emails, { orderId: 'order-1', kind: 'ready' }), WorkspaceNotFoundError)
    await assert.rejects(previewOrderEmail(store, null, emails, { orderId: 'order-1', kind: 'ready' }))
    await setRole(store, membership, 'employee')
    await assert.rejects(change('order-2', 'confirmed', confirmPrint), WorkspaceForbiddenError)
    await assert.rejects(previewOrderEmail(store, actor, emails, { orderId: 'order-1', kind: 'confirmed' }), WorkspaceForbiddenError)
    assert.equal((await change('order-1', 'ready', await review('order-1', 'ready'))).email?.state, 'sent')
    assert.deepEqual([await status('order-2'), sent.length], ['requested', 1])
    await add('order-3', { status: 'declined' })
    await assert.rejects(review('order-3', 'ready'), WorkspaceValidationError)
    await add('order-4', { status: 'confirmed' })
    // Previewing the ready email early is fine; sending it before the order is ready isn't.
    await assert.rejects(sendOrderEmail(store, actor, emails, { orderId: 'order-4', kind: 'ready' }, { fingerprint: await review('order-4', 'ready'), acceptDuplicate: true }), WorkspaceValidationError)
  })

  test(`${name}: deleting or restoring a bakery clears its email records, and backups leave them out`, async () => {
    const { add, change, review, rows, store, actor, bakery } = await setup(create())
    await add('order-1')
    await change('order-1', 'confirmed', await review('order-1', 'confirmed'))
    const backup = JSON.parse(JSON.stringify(await exportBakeryBackup(store, actor)))
    assert.doesNotMatch(JSON.stringify(backup), /msg-1|orderEmails/)
    await restoreBakeryFromBackup(store, actor, { dryRun: false, confirm: bakery.storefront.slug, export: backup })
    assert.equal(rows().length, 0)
    await add('order-2')
    await change('order-2', 'confirmed', await review('order-2', 'confirmed'))
    assert.equal(rows().length, 1)
    await store.deleteBakeryTenant(bakery.id)
    assert.equal(rows().length, 0)
  })
}
