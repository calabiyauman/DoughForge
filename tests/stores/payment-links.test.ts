import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createDemoWorld, demoRequest } from '@/lib/demo/backend'
import { composeOrderEmail } from '@/lib/orderEmail/template'
import {
  normalizePaymentHandle, orderPayment, parsePaymentHandles, paymentDue, paymentLine, paymentLinks, paymentNote, paymentServices, paymentUrl, savedPaymentHandles,
} from '@/lib/payments/handles'
import { SAMPLE_CHAT } from '@/lib/social/chatLinks'
import { paymentLinkOf } from '@/lib/social/rules'
import { WorkspaceValidationError } from '@/lib/workspace/errors'
import { applyRecordedDeposit, buildInvoiceFromRequest } from '@/lib/workspace/invoices'
import { MemoryWorkspaceStore } from '@/lib/workspace/memoryStore'
import { assertSameSiteJson } from '@/lib/workspace/sameSite'
import { bakeryFor, now, order } from '../helpers/assistantFixture'

const handles = { venmo: 'Little-Loaves', cashApp: 'LittleLoaves' }

test('Venmo usernames and $cashtags are checked and stored without their prefix', () => {
  for (const [given, saved] of [['Little-Loaves', 'Little-Loaves'], ['  @loaves_24 ', 'loaves_24'], ['', ''], ['   ', ''],
    ['https://venmo.com/u/Little-Loaves', 'Little-Loaves'], ['https://account.venmo.com/u/Little-Loaves?txn=pay', 'Little-Loaves'],
    ['venmo.com/Little-Loaves/', 'Little-Loaves']]) {
    assert.equal(normalizePaymentHandle('venmo', given), saved, given)
  }
  for (const [given, saved] of [['$Loaves24', 'Loaves24'], ['loaves', 'loaves'], ['a', 'a'], ['https://cash.app/$Loaves24', 'Loaves24'],
    ['cash.app/$Loaves24/12.50', 'Loaves24'], ['https://cash.app/%24Loaves24', 'Loaves24']]) {
    assert.equal(normalizePaymentHandle('cashApp', given), saved, given)
  }
  for (const bad of ['abcd', 'a'.repeat(31), '1loaves', '@@loaves', '$loaves', 'two words', 'loaves!', 'loaves?x=1', 'löaves', 'me@example.com',
    'https://evil.example/u/loaves', 'https://venmo.com.evil.example/u/loaves', 'https://user@venmo.com/u/loaves', 'https://venmo.com:8443/u/loaves',
    'https://venmo.com/about', 'https://venmo.com/u/loaves/more', 'javascript://venmo.com/u/loaves', 'https://cash.app/$loaves', 'https://venmo.com/u/%E0%A4%A']) {
    assert.equal(normalizePaymentHandle('venmo', bad), null, bad)
  }
  for (const bad of ['12345', 'a'.repeat(21), 'little-loaves', 'little_loaves', '$$loaves', '@loaves', '$', 'https://cash.app/help',
    'https://cash.app/$loaves/abc', 'https://cash.app/$loaves/1/2', 'https://evil.example/$loaves', 'https://venmo.com/u/loaves']) {
    assert.equal(normalizePaymentHandle('cashApp', bad), null, bad)
  }
})

test('saving needs both fields as text, and bad saved values are ignored', () => {
  assert.deepEqual(parsePaymentHandles({ venmo: '@Little-Loaves', cashApp: '$LittleLoaves', extra: 'x' }), handles)
  for (const bad of [null, [], {}, { venmo: 'loaves' }, { venmo: 5, cashApp: '' }, { venmo: { $ne: '' }, cashApp: '' }]) {
    assert.throws(() => parsePaymentHandles(bad), WorkspaceValidationError)
  }
  assert.deepEqual(savedPaymentHandles({ venmo: 'evil/../x', cashApp: 'Loaves' }), { venmo: '', cashApp: 'Loaves' })
  assert.deepEqual(paymentServices(undefined), [])
  assert.throws(() => paymentUrl('venmo', 'x/../y', 500), WorkspaceValidationError)
})

test('links fill in the amount, and the note holds only the order reference', () => {
  const id = '3f2a91bc-0000-4000'
  assert.equal(paymentUrl('venmo', 'Little-Loaves', 1250, id), 'https://venmo.com/Little-Loaves?txn=pay&amount=12.50&note=Order%203F2A91BC')
  assert.equal(paymentUrl('cashApp', 'LittleLoaves', 1250, id), 'https://cash.app/$LittleLoaves/12.50')
  assert.equal(paymentUrl('venmo', 'Little-Loaves'), 'https://venmo.com/u/Little-Loaves')
  assert.equal(paymentUrl('cashApp', 'LittleLoaves', null), 'https://cash.app/$LittleLoaves')
  assert.equal(paymentUrl('cashApp', 'LittleLoaves', 50), 'https://cash.app/$LittleLoaves')
  assert.equal(paymentUrl('venmo', 'Little-Loaves', -5), 'https://venmo.com/u/Little-Loaves')
  assert.equal(paymentNote(), 'Bakery order')
  const links = paymentLinks(handles, 1250, id)
  assert.deepEqual(links.map(({ name, handle }) => [name, handle]), [['Venmo', '@Little-Loaves'], ['Cash App', '$LittleLoaves']])
  // The inbox accepts them unchanged.
  for (const { url } of links) assert.equal(paymentLinkOf(url), url)
  assert.equal(paymentLine(links[1], 1250), 'Pay $12.50 with Cash App: https://cash.app/$LittleLoaves/12.50')
  assert.deepEqual(paymentLinks({ venmo: '', cashApp: '' }, 1250), [])
})

test('customers are asked for the deposit, then the balance, and only on a confirmed or ready order', async () => {
  const { bakery: plain } = await bakeryFor(new MemoryWorkspaceStore())
  const bakery = { ...plain, payments: handles, storefront: { ...plain.storefront, depositPercent: 50 } }
  const request = order(bakery.id, 'bun', { status: 'confirmed' })
  const invoice = buildInvoiceFromRequest(bakery, request, now, 'inv')
  assert.deepEqual(paymentDue(invoice, 'confirmed'), { kind: 'deposit', amountCents: 900 })
  assert.deepEqual(paymentDue(applyRecordedDeposit(invoice, 400, now), 'confirmed'), { kind: 'deposit', amountCents: 500 })
  assert.deepEqual(paymentDue(applyRecordedDeposit(invoice, 900, now), 'confirmed'), { kind: 'balance', amountCents: 900 })
  assert.deepEqual(paymentDue(invoice, 'ready'), { kind: 'balance', amountCents: 1800 })
  assert.equal(paymentDue(applyRecordedDeposit(invoice, 1800, now), 'confirmed'), null)
  assert.equal(paymentDue({ ...invoice, status: 'void' }, 'confirmed'), null)
  const full = buildInvoiceFromRequest({ ...bakery, storefront: { ...bakery.storefront, depositPercent: 100 } }, request, now, 'inv')
  assert.deepEqual(paymentDue(full, 'confirmed'), { kind: 'balance', amountCents: 1800 })

  const payment = orderPayment(bakery, request, invoice)!
  assert.doesNotMatch(JSON.stringify(payment), /Robin|Baker|buyer|example|617|PRIVATE|Bun/)
  for (const status of ['requested', 'waitlisted', 'completed', 'declined'] as const) assert.equal(orderPayment(bakery, { ...request, status }, invoice), null)
  assert.equal(orderPayment(plain, request, invoice), null)
  assert.equal(orderPayment(bakery, request, { ...invoice, bakeryId: 'other' }), null)

  const email = composeOrderEmail('confirmed', { order: request, bakeryName: 'Loaves', location: null, from: 'a@example.test', replyTo: null,
    payment: { ...payment, statusUrl: 'https://shop.example/shop/a/order/b.c' } })
  assert.match(email.text, /Deposit due: \$9\.00\nPay with Venmo \(@Little-Loaves\): https:\/\/venmo\.com\/Little-Loaves\?txn=pay&amount=9\.00/)
  assert.match(email.text, /Order status: https:\/\/shop\.example/)
  assert.match(email.html, /<a href="https:\/\/venmo\.com\/Little-Loaves\?txn=pay&amp;amount=9\.00&amp;note=Order%20AAAA1111">Pay with Venmo/)
})

test('payment changes come only from DoughForge pages', () => {
  const post = (headers: Record<string, string>) => new Request('https://shop.example/api/workspace/payments', { method: 'PATCH', headers })
  assertSameSiteJson(post({ 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' }))
  assert.throws(() => assertSameSiteJson(post({ 'content-type': 'text/plain' })))
  assert.throws(() => assertSameSiteJson(post({ 'content-type': 'application/json', 'sec-fetch-site': 'cross-site' })))
  assert.doesNotMatch(readFileSync('app/shop/[slug]/order/[token]/page.tsx', 'utf8'), /Analytics|AdsTags/)
})

test('the demo and sample shop never link to a real handle or Page', async () => {
  const world = await createDemoWorld()
  assert.equal((await world.store.getBakery(world.membership.bakeryId))?.payments, undefined)
  for (const service of ['venmo', 'cashApp']) {
    const response = await demoRequest(world, '/api/workspace/inbox', { method: 'POST', body: JSON.stringify({ action: 'payment', id: 'demo-messenger-maya', service, amountCents: 2000 }) })
    const { line, url } = await response.json()
    assert.match(url, /^https:\/\/example\.com\//)
    assert.match(line, /\$20\.00/)
  }
  assert.deepEqual(SAMPLE_CHAT.map(({ url }) => url), ['/demo#inbox'])
  for (const file of ['components/shop/ShopClient.tsx', 'components/site/SiteClient.tsx']) assert.match(readFileSync(file, 'utf8'), /demo \? SAMPLE_CHAT : chat/)
  assert.doesNotMatch(readFileSync('components/shop/ChatBubble.tsx', 'utf8'), /<script|next\/script|connect\.facebook/)
})
