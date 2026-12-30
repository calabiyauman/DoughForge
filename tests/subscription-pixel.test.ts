import { test } from 'node:test'
import assert from 'node:assert/strict'
import { subscriptionEvent } from '../lib/analytics/subscription'
const receipt = { eventId: 'e438053a-f156-4567-a30f-481b57db8952', live: true, firstPayment: true, status: 'paid', amountCents: 2599, currency: 'USD' }
test('first confirmed payment emits only amount, currency and opaque ID', () => {
  assert.deepEqual(subscriptionEvent(receipt, true), { value: 25.99, currency: 'USD', eventID: receipt.eventId })
})
test('exclude unconsented, test, renewal, unpaid and invalid receipts', () => {
  assert.equal(subscriptionEvent(receipt, false), null)
  for (const change of [{ live: false }, { firstPayment: false }, { status: 'pending' }, { amountCents: 0 }, { currency: 'CAD' }, { eventId: 'private' }]) {
    assert.equal(subscriptionEvent({ ...receipt, ...change }, true), null)
  }
})
