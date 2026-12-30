import assert from 'node:assert/strict'
import test from 'node:test'
import { setBakerySuspended } from '@/lib/admin/suspension'
import { MemoryEmailLog } from '@/lib/orderEmail/log'
import type { EmailMessage } from '@/lib/orderEmail/resend'
import { changeOrderStatus, previewOrderEmail, type OrderEmails } from '@/lib/orderEmail/service'
import { savedPaymentHandles } from '@/lib/payments/handles'
import { emailOrderLink, getPublicOrderStatus, orderStatusPath, receiptStatusPath, staffPaymentFor, staffPayments } from '@/lib/payments/orderStatus'
import { getPaymentHandles, replyPaymentLine, savePaymentHandles } from '@/lib/payments/service'
import { signToken } from '@/lib/signedToken'
import { chatButtonOn, saveChatButton } from '@/lib/social/chat'
import { WorkspaceAuthError, WorkspaceForbiddenError, WorkspaceKillSwitchError, WorkspaceNotFoundError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { MongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { parseBakeryRestoreInput } from '@/lib/workspace/restore'
import {
  deleteBakeryTenant, exportBakeryBackup, getPublicStorefront, recordInvoiceDeposit, restoreBakeryFromBackup, updateShopRequestStatus,
} from '@/lib/workspace/service'
import type { WorkspaceStore } from '@/lib/workspace/store'
import { bakeryFor, now, order, setRole, stores } from '../helpers/assistantFixture'

const keys = { secret: 'made-up-secret-for-tests-only-0000000', origin: 'https://shop.example' }
const handles = { venmo: 'Little-Loaves', cashApp: 'LittleLoaves' }
const none = { venmo: '', cashApp: '' }
const tokenOf = (path: string) => path.split('/').pop()!

async function setUp(store: WorkspaceStore, userId = 'owner', id = 'aaaa1111-0000') {
  const base = await bakeryFor(store, userId)
  const bakery = await store.updateStorefront(base.bakery.id, { ...base.bakery.storefront, enabled: true, depositPercent: 50 }, now)
  const request = await store.createRequest(order(bakery.id, 'bun', { id }))
  const { slug } = bakery.storefront
  const status = (token = tokenOf(orderStatusPath(keys.secret, slug, request)), env = {}) => getPublicOrderStatus(store, slug, token, keys.secret, env)
  return { ...base, bakery, request, slug, status }
}

for (const [name, open] of stores) {
  test(`${name}: owners and managers save payment handles, and other changes keep them`, async () => {
    const store = await open()
    const { actor, membership, bakery } = await setUp(store)
    assert.deepEqual(await getPaymentHandles(store, actor), none)
    await assert.rejects(savePaymentHandles(store, null, handles), WorkspaceAuthError)
    assert.deepEqual(await savePaymentHandles(store, actor, { venmo: '@Little-Loaves', cashApp: 'https://cash.app/$LittleLoaves' }), handles)
    await store.updateStorefront(bakery.id, bakery.storefront, now)
    await store.setBakeryLogo(bakery.id, '', now)
    assert.deepEqual(await getPaymentHandles(store, actor), handles)
    await assert.rejects(savePaymentHandles(store, actor, { venmo: 'no', cashApp: '' }), WorkspaceValidationError)

    await setRole(store, membership, 'employee')
    await assert.rejects(savePaymentHandles(store, actor, none), WorkspaceForbiddenError)
    await setRole(store, membership, 'manager')
    assert.deepEqual(await savePaymentHandles(store, actor, { venmo: '', cashApp: 'Loaves' }), { venmo: '', cashApp: 'Loaves' })
    assert.deepEqual(savedPaymentHandles((await store.getBakery(bakery.id))!.payments), { venmo: '', cashApp: 'Loaves' })
  })

  test(`${name}: handles and order links stay inside one bakery`, async () => {
    const store = await open()
    const first = await setUp(store)
    const second = await setUp(store, 'rival', 'bbbb2222-0000')
    await savePaymentHandles(store, first.actor, handles)
    await assert.rejects(savePaymentHandles(store, second.actor, none, first.bakery.id), WorkspaceForbiddenError)
    await assert.rejects(getPaymentHandles(store, second.actor, first.bakery.id), WorkspaceForbiddenError)
    assert.deepEqual(await getPaymentHandles(store, second.actor), none)

    // Handles aren't in the public shop data.
    assert.doesNotMatch(JSON.stringify(await getPublicStorefront(store, first.slug, {})), /Little-Loaves|LittleLoaves/)

    const token = tokenOf(orderStatusPath(keys.secret, first.slug, first.request))
    await assert.rejects(second.status(token), WorkspaceNotFoundError)
    await assert.rejects(second.status(tokenOf(orderStatusPath(keys.secret, second.slug, { id: first.request.id, bakeryId: second.bakery.id }))), WorkspaceNotFoundError)
    for (const bad of ['', 'x.y', first.request.id, `${token}x`, signToken(keys.secret, 'unsubscribe', JSON.stringify([first.bakery.id, first.request.id])),
      tokenOf(orderStatusPath('another-secret-another-secret-000000', first.slug, first.request))]) {
      await assert.rejects(first.status(bad), WorkspaceNotFoundError, bad)
    }

    // Another bakery's order adds nothing to a reply.
    await updateShopRequestStatus(store, second.actor, second.request.id, 'confirmed')
    assert.equal((await replyPaymentLine(store, first.bakery.id, second.request.id, { service: 'cashApp' })).url, 'https://cash.app/$LittleLoaves')
  })

  test(`${name}: the order page offers payment only after confirmation and until it’s recorded`, async () => {
    const store = await open()
    const { actor, bakery, request, slug, status } = await setUp(store)
    assert.equal(await receiptStatusPath(store, slug, request, keys), orderStatusPath(keys.secret, slug, request))
    assert.deepEqual(staffPayments(bakery, [request], [], keys, {}), {})
    await savePaymentHandles(store, actor, handles)
    assert.equal(await receiptStatusPath(store, slug, request, keys), orderStatusPath(keys.secret, slug, request))

    const waiting = await status()
    assert.deepEqual([waiting.status, waiting.payment, waiting.reference], ['requested', null, 'AAAA1111'])
    assert.doesNotMatch(JSON.stringify(waiting), new RegExp(`Robin|buyer|617|PRIVATE|${bakery.id}|aaaa1111-0000`))

    await updateShopRequestStatus(store, actor, request.id, 'confirmed')
    const confirmed = await status()
    assert.deepEqual([confirmed.payment?.kind, confirmed.payment?.amountCents], ['deposit', 900])
    assert.equal(confirmed.payment?.links[1].url, 'https://cash.app/$LittleLoaves/9.00')
    assert.equal((await replyPaymentLine(store, bakery.id, request.id, { service: 'venmo' })).url, 'https://venmo.com/Little-Loaves?txn=pay&amount=9.00&note=Order%20AAAA1111')
    assert.equal((await replyPaymentLine(store, bakery.id, request.id, { service: 'cashApp', amountCents: 500 })).url, 'https://cash.app/$LittleLoaves/5.00')
    for (const amountCents of [0, -1, 1.5, 'abc', 2_000_000]) await assert.rejects(replyPaymentLine(store, bakery.id, request.id, { service: 'venmo', amountCents }), WorkspaceValidationError)
    await assert.rejects(replyPaymentLine(store, bakery.id, request.id, { service: 'zelle' }), WorkspaceValidationError)

    // Looking at the page records nothing.
    const invoice = (await store.getInvoiceByRequest(request.id))!
    assert.equal(invoice.depositRecordedCents, 0)
    const part = await recordInvoiceDeposit(store, actor, invoice.id, 900)
    assert.equal((await staffPaymentFor(store, part, keys))?.payment?.amountCents, 900)
    assert.equal((await status()).payment?.kind, 'balance')

    // After the season ends, the order can still be paid.
    await store.updateStorefront(bakery.id, { ...bakery.storefront, shopAvailableUntil: '2020-01-01' }, now)
    assert.equal((await status()).shopHref, null)
    await assert.rejects(status(undefined, { DOUGHFORGE_KILL_SWITCH: 'public-shop' }), WorkspaceKillSwitchError)
    await store.updateStorefront(bakery.id, { ...bakery.storefront, enabled: false }, now)
    assert.equal((await status()).status, 'confirmed')
    assert.equal((await status()).shopHref, null)
    await store.updateStorefront(bakery.id, bakery.storefront, now)

    await recordInvoiceDeposit(store, actor, invoice.id, 900)
    const paid = await status()
    assert.deepEqual([paid.payment, paid.paid], [null, true])

    if (store instanceof MongoWorkspaceStore) {
      await setBakerySuspended(store['db'], bakery.id, true)
      await assert.rejects(status(), WorkspaceNotFoundError)
    }
  })

  test(`${name}: the confirmation email carries payment links only when handles are saved`, async () => {
    const store = await open()
    const { actor, request } = await setUp(store)
    const sent: EmailMessage[] = []
    const emails: OrderEmails = {
      channel: { from: 'orders@example.test', dailyLimit: 10, provider: { send: async message => { sent.push(message); return { state: 'sent', messageId: 'm1' } } } },
      log: new MemoryEmailLog(), contactEmail: async () => null, orderLink: emailOrderLink(keys, {}),
    }
    const preview = async (kind: 'confirmed' | 'ready') => {
      const result = await previewOrderEmail(store, actor, emails, { orderId: request.id, kind })
      assert.ok(result.available)
      return result
    }
    const before = await preview('confirmed')
    assert.doesNotMatch(before.text, /\$|Pay with/)
    assert.match(before.text, /Order status: https:\/\/shop\.example\/shop\//)
    await savePaymentHandles(store, actor, handles)
    await assert.rejects(changeOrderStatus(store, actor, async () => emails, request.id, 'confirmed', { fingerprint: before.fingerprint }), WorkspaceValidationError)
    const reviewed = await preview('confirmed')
    assert.match(reviewed.text, /Deposit due: \$9\.00/)
    assert.match(reviewed.text, /https:\/\/shop\.example\/shop\//)
    assert.equal((await changeOrderStatus(store, actor, async () => emails, request.id, 'confirmed', { fingerprint: reviewed.fingerprint })).email?.state, 'sent')
    // The saved invoice gives the same email that was reviewed.
    assert.equal((await preview('confirmed')).fingerprint, reviewed.fingerprint)
    assert.doesNotMatch((await preview('ready')).text, /Pay with/)
  })

  test(`${name}: handles and the chat setting come back from a backup and go with the bakery`, async () => {
    const store = await open()
    const { actor, bakery, slug } = await setUp(store)
    const backup = async () => JSON.parse(JSON.stringify(await exportBakeryBackup(store, actor)))
    const restore = (data: unknown) => restoreBakeryFromBackup(store, actor, parseBakeryRestoreInput({ confirm: slug, export: data, dryRun: false }))
    const saved = async () => { const found = (await store.getBakery(bakery.id))!; return [savedPaymentHandles(found.payments), chatButtonOn(found)] }

    const older = await backup()
    await savePaymentHandles(store, actor, handles)
    await saveChatButton(store, actor, false)
    const data = await backup()
    assert.deepEqual([data.bakery.payments, data.bakery.chatButton], [handles, false])

    await savePaymentHandles(store, actor, none)
    await saveChatButton(store, actor, true)
    await restore(data)
    assert.deepEqual(await saved(), [handles, false])

    const tampered = structuredClone(data)
    tampered.bakery.payments.venmo = 'https://evil.example/u/loaves'
    await assert.rejects(restore(tampered), WorkspaceValidationError)
    assert.deepEqual(await saved(), [handles, false])

    await restore(older)
    assert.deepEqual(await saved(), [none, true])

    await savePaymentHandles(store, actor, handles)
    await deleteBakeryTenant(store, actor, { confirm: slug })
    assert.equal(await store.getBakery(bakery.id), null)
    if (store instanceof MongoWorkspaceStore) assert.deepEqual(await store['db'].collection('bakeries').find({}).toArray(), [])
  })

  test(`${name}: only the owner switches the chat button`, async () => {
    const store = await open()
    const { actor, membership, bakery } = await setUp(store)
    const rival = await setUp(store, 'rival', 'bbbb2222-0000')
    assert.equal(chatButtonOn(bakery), true)
    await assert.rejects(saveChatButton(store, null, false), WorkspaceAuthError)
    await assert.rejects(saveChatButton(store, actor, 'no'), WorkspaceValidationError)
    await assert.rejects(saveChatButton(store, rival.actor, false, bakery.id), WorkspaceForbiddenError)
    for (const role of ['manager', 'employee'] as const) {
      await setRole(store, membership, role)
      await assert.rejects(saveChatButton(store, actor, false), WorkspaceForbiddenError)
    }
    await setRole(store, membership, 'owner')
    assert.equal(await saveChatButton(store, actor, false), false)
    assert.equal(chatButtonOn((await store.getBakery(bakery.id))!), false)
    assert.equal(chatButtonOn((await store.getBakery(rival.bakery.id))!), true)
  })
}
