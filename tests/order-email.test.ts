import assert from 'node:assert/strict'
import test from 'node:test'
import { isEmailAddress, orderEmailConfig } from '@/lib/orderEmail/config'
import { resendProvider, type EmailMessage, type SendResult } from '@/lib/orderEmail/resend'
import { composeOrderEmail } from '@/lib/orderEmail/template'
import type { Location, ShopRequest } from '@/lib/workspace/types'

const env = { RESEND_API_KEY: 're_test', ORDER_EMAIL_FROM: 'Bakery Orders <orders@example.test>' }
const order: ShopRequest = {
  id: '3f2a91bc-0000', bakeryId: 'bakery', customerName: 'José O’Brien', email: 'buyer@example.test', phone: '617-555-1234',
  fulfillment: 'pickup', preferredDate: '2026-05-02', locationId: 'main', locationName: 'Main', notes: 'PRIVATE note',
  items: [{ catalogItemId: 'bun', name: 'Bun', quantity: 6, unitPriceCents: 300 }, { catalogItemId: 'pie', name: 'Pie & cream', quantity: 1, unitPriceCents: 900 }],
  estimatedSubtotalCents: 2700, estimatedDeliveryFeeCents: 0, status: 'requested', createdAt: '', updatedAt: '',
}
const location: Location = { id: 'main', bakeryId: 'bakery', name: 'Main', city: 'Boston', region: 'MA', createdAt: '', updatedAt: '' }
const compose = (kind: 'confirmed' | 'ready', changes: Partial<ShopRequest> = {}, bakeryName = 'Little Loaves', replyTo: string | null = 'hello@example.test') =>
  composeOrderEmail(kind, { order: { ...order, ...changes }, bakeryName, location, from: env.ORDER_EMAIL_FROM, replyTo })

test('order email is off unless the key and a valid sender are set, and the kill switch turns it off', () => {
  assert.deepEqual(orderEmailConfig(env), { apiKey: 're_test', from: env.ORDER_EMAIL_FROM, dailyLimit: 100 })
  assert.equal(orderEmailConfig({ ...env, ORDER_EMAIL_FROM: 'orders@example.test' })?.from, 'orders@example.test')
  for (const changes of [{ RESEND_API_KEY: '' }, { RESEND_API_KEY: undefined }, { ORDER_EMAIL_FROM: '' }, { ORDER_EMAIL_FROM: 'Orders' },
    { ORDER_EMAIL_FROM: 'a@example.test, b@example.test' }, { ORDER_EMAIL_FROM: 'Orders\r\nBcc: x@example.test <a@example.test>' },
    { DOUGHFORGE_KILL_SWITCH: 'email' }, { DOUGHFORGE_KILL_SWITCH: 'all' }]) {
    assert.equal(orderEmailConfig({ ...env, ...changes }), null)
  }
  assert.ok(orderEmailConfig({ ...env, DOUGHFORGE_KILL_SWITCH: 'assistant' }))
  assert.equal(orderEmailConfig({ ...env, ORDER_EMAIL_DAILY_LIMIT: '0' })?.dailyLimit, 0)
  assert.equal(orderEmailConfig({ ...env, ORDER_EMAIL_DAILY_LIMIT: 'lots' })?.dailyLimit, 100)
  for (const value of ['', 'a@b', 'a@example.test,b@example.test', 'A <a@example.test>', 'a@example.test\nBcc: b@example.test', 'a b@example.test', `${'a'.repeat(65)}@example.test`]) {
    assert.equal(isEmailAddress(value), false)
  }
})

test('both emails say only what the order says, in matching text and HTML', () => {
  const confirmed = compose('confirmed')
  assert.equal(confirmed.to, 'buyer@example.test')
  assert.equal(confirmed.subject, 'Order 3F2A91BC confirmed by Little Loaves')
  assert.equal(confirmed.text, [
    'Hi José O’Brien,', 'Little Loaves has confirmed your order 3F2A91BC.', 'Pickup: Saturday, May 2, 2026\nLocation: Main, Boston, MA',
    'Items:\n6 × Bun\n1 × Pie & cream', 'Questions? Reply to this email to reach Little Loaves.',
  ].join('\n\n'))
  assert.match(confirmed.html, /6 × Bun<br>1 × Pie &amp; cream/)
  assert.match(compose('ready').subject, /is ready for pickup$/)
  const delivery = compose('ready', { fulfillment: 'local_delivery' }, 'Little Loaves', null)
  assert.match(delivery.text, /is ready for local delivery\.\n\nLocal delivery: Saturday[\s\S]*Contact Little Loaves directly/)
  for (const email of [confirmed, compose('ready'), delivery]) {
    assert.doesNotMatch(JSON.stringify(email), /\$|paid|deposit|balance|invoice|27\.00|PRIVATE|617-555/i)
  }
})

test('hostile names and labels can’t add headers, markup or links', () => {
  const email = compose('confirmed', {
    customerName: 'Visit https://evil.test', locationName: '<script>alert(1)</script>',
    items: [{ catalogItemId: 'x', name: '<img src=x onerror="go()">\r\nBcc: a@example.test', quantity: 1, unitPriceCents: 0 }],
  }, 'Loaves\r\nBcc: victim@example.test\u202E')
  assert.match(email.text, /^Hello,\n/)
  assert.doesNotMatch(email.subject, /[\r\n\u202E]/)
  assert.doesNotMatch(email.html, /<script|<img|evil/)
  assert.ok(!email.text.split('\n').some(line => line.startsWith('Bcc:')))
  assert.notEqual(compose('confirmed').fingerprint, compose('confirmed', { email: 'other@example.test' }).fingerprint)
})

test('Resend answers become sent, definitely failed, or unknown, and nothing is retried', async () => {
  const message: EmailMessage = { ...compose('ready'), idempotencyKey: 'order-email/1' }
  const calls: Array<[string, RequestInit]> = []
  const send = (respond: () => Response | Promise<Response>): Promise<SendResult> =>
    resendProvider('re_test', async (url, init) => { calls.push([String(url), init!]); return respond() }).send(message)
  assert.deepEqual(await send(() => Response.json({ id: 'msg-1' })), { state: 'sent', messageId: 'msg-1' })
  const [url, init] = calls[0]
  const headers = new Headers(init.headers)
  assert.deepEqual([url, init.method, headers.get('authorization'), headers.get('idempotency-key')],
    ['https://api.resend.com/emails', 'POST', 'Bearer re_test', 'order-email/1'])
  assert.deepEqual(Object.keys(JSON.parse(String(init.body))).sort(), ['from', 'html', 'reply_to', 'subject', 'text', 'to'])
  for (const [status, failure] of [[401, 'settings'], [403, 'settings'], [422, 'rejected'], [429, 'busy']] as const) {
    assert.deepEqual(await send(() => new Response('private detail', { status })), { state: 'failed', failure })
  }
  for (const respond of [() => new Response('', { status: 500 }), () => new Response('', { status: 409 }), () => new Response('not json'),
    () => Response.json({}), () => { throw new DOMException('timed out', 'TimeoutError') }]) {
    assert.deepEqual(await send(respond), { state: 'unknown' })
  }
  assert.equal(calls.length, 10)
})
