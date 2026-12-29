import assert from 'node:assert/strict'
import test from 'node:test'
import { addonPurchaseEnabled, stagedAddonEntitlements } from '../lib/billing/addons'
import { creditMeteringEnabled, packCheckoutEnabled, sandboxStripeKey } from '../lib/billing/config'
import {
  captureReservation,
  grantPurchasedCredits,
  refreshWalletPeriod,
  releaseReservation,
  reserveCredits,
  reversePurchasedCredits,
} from '../lib/billing/ledger'
import { MemoryBillingStore } from '../lib/billing/memoryStore'
import { creditPeriodContaining } from '../lib/billing/period'
import { parseBudgetInput, parsePackPurchaseInput } from '../lib/billing/service'
import { signStripePayload, verifyStripeSignature } from '../lib/billing/stripeSignature'
import { processStripeEvent } from '../lib/billing/webhook'
import { WorkspaceError, WorkspaceValidationError } from '../lib/workspace/errors'

const bakeryId = 'bakery-1'
const now = new Date('2026-03-31T12:00:00.000Z')

test('monthly credit periods keep the subscription day across short months', () => {
  const period = creditPeriodContaining('2026-01-31T00:00:00.000Z', new Date('2026-02-28T00:00:00.000Z'))
  assert.equal(period.start, '2026-02-28T00:00:00.000Z')
  assert.equal(period.end, '2026-03-31T00:00:00.000Z')
  const annual = creditPeriodContaining('2026-01-15T00:00:00.000Z', new Date('2026-03-20T00:00:00.000Z'))
  assert.equal(annual.start, '2026-03-15T00:00:00.000Z')
})

test('included credits reset monthly and purchased credits stay separate', async () => {
  const store = new MemoryBillingStore()
  await refreshWalletPeriod(store, bakeryId, 'cottage', '2026-01-31T00:00:00.000Z', new Date('2026-01-31T00:00:00.000Z'))
  await grantPurchasedCredits(store, bakeryId, 'pack:one', 100, new Date('2026-02-01T00:00:00.000Z'))
  const reserved = await reserveCredits(store, bakeryId, 'job-1', 'marketing_campaign', new Date('2026-02-01T00:00:00.000Z'))
  await captureReservation(store, bakeryId, reserved.actionId, new Date('2026-02-01T00:00:00.000Z'))
  const beforeReset = await store.getWallet(bakeryId)
  assert.equal(beforeReset?.includedRemaining, 185)
  assert.equal(beforeReset?.purchasedRemaining, 100)
  const after = await refreshWalletPeriod(store, bakeryId, 'cottage', '2026-01-31T00:00:00.000Z', new Date('2026-03-01T00:00:00.000Z'))
  assert.equal(after.includedRemaining, 200)
  assert.equal(after.purchasedRemaining, 100)
  assert.equal(after.periodUsed, 0)
})

test('reservations capture once, retry without a second debit, and release on failure', async () => {
  const store = new MemoryBillingStore()
  await refreshWalletPeriod(store, bakeryId, 'professional', '2026-03-01T00:00:00.000Z', now)
  const first = await reserveCredits(store, bakeryId, 'job-2', 'social_post', now)
  const again = await reserveCredits(store, bakeryId, 'job-2', 'social_post', now)
  assert.equal(again.id, first.id)
  await captureReservation(store, bakeryId, 'job-2', now)
  await captureReservation(store, bakeryId, 'job-2', now)
  const captured = await store.getWallet(bakeryId)
  assert.equal(captured?.includedRemaining, 598)
  assert.equal(captured?.periodUsed, 2)
  await reserveCredits(store, bakeryId, 'job-3', 'recipe_development', now)
  await releaseReservation(store, bakeryId, 'job-3', now)
  const released = await store.getWallet(bakeryId)
  assert.equal(released?.includedRemaining, 598)
})

test('concurrent reservations cannot overspend the last credits', async () => {
  const store = new MemoryBillingStore()
  await refreshWalletPeriod(store, bakeryId, 'cottage', '2026-03-01T00:00:00.000Z', now)
  const wallet = await store.getWallet(bakeryId)
  assert.ok(wallet)
  await store.compareAndSetWallet(bakeryId, wallet!.version, { ...wallet!, includedRemaining: 5, purchasedRemaining: 0, version: wallet!.version + 1 })
  const results = await Promise.allSettled([
    reserveCredits(store, bakeryId, 'race-a', 'marketing_image', now),
    reserveCredits(store, bakeryId, 'race-b', 'marketing_image', now),
  ])
  const fulfilled = results.filter(result => result.status === 'fulfilled')
  const rejected = results.filter(result => result.status === 'rejected')
  assert.equal(fulfilled.length, 1)
  assert.equal(rejected.length, 1)
  const after = await store.getWallet(bakeryId)
  assert.equal((after?.includedRemaining ?? 0) + (after?.reservedIncluded ?? 0), 5)
})

test('a usage cap blocks work even when credits remain, and a refund can pause spending', async () => {
  const store = new MemoryBillingStore()
  await refreshWalletPeriod(store, bakeryId, 'cottage', '2026-03-01T00:00:00.000Z', now)
  const wallet = await store.getWallet(bakeryId)
  await store.compareAndSetWallet(bakeryId, wallet!.version, { ...wallet!, monthlyUsageCap: 3, version: wallet!.version + 1 })
  await assert.rejects(reserveCredits(store, bakeryId, 'cap-1', 'marketing_image', now), (error: unknown) => error instanceof WorkspaceError && error.code === 'usage_limit')
  const capped = await store.getWallet(bakeryId)
  await store.compareAndSetWallet(bakeryId, capped!.version, { ...capped!, monthlyUsageCap: null, version: capped!.version + 1 })
  await grantPurchasedCredits(store, bakeryId, 'pack:two', 100, now)
  const funded = await store.getWallet(bakeryId)
  await store.compareAndSetWallet(bakeryId, funded!.version, { ...funded!, includedRemaining: 0, version: funded!.version + 1 })
  await reserveCredits(store, bakeryId, 'spend-bought', 'expansion_analysis', now)
  await captureReservation(store, bakeryId, 'spend-bought', now)
  const afterSpend = await store.getWallet(bakeryId)
  assert.ok((afterSpend?.purchasedRemaining ?? 0) < 100)
  await reversePurchasedCredits(store, bakeryId, 'refund:two', 100, now)
  const refunded = await store.getWallet(bakeryId)
  assert.equal(refunded?.suspended, true)
  await assert.rejects(reserveCredits(store, bakeryId, 'after-refund', 'business_question', now), (error: unknown) => error instanceof WorkspaceError && error.code === 'credits_suspended')
})

test('budget and pack confirmation stay owner-checked values, and planned add-ons stay off', () => {
  assert.deepEqual(parseBudgetInput({ extraSpendLimitCents: 0, monthlyUsageCap: null }), { extraSpendLimitCents: 0, monthlyUsageCap: null })
  assert.throws(() => parseBudgetInput({ extraSpendLimitCents: -1 }), WorkspaceValidationError)
  assert.throws(() => parsePackPurchaseInput({ quantity: 1 }), WorkspaceValidationError)
  assert.deepEqual(parsePackPurchaseInput({ quantity: 2, confirm: true }), { quantity: 2, confirm: true })
  assert.deepEqual(stagedAddonEntitlements(), {
    competitor_monitoring: false,
    additional_location: false,
    automated_marketing: false,
    market_intelligence: false,
  })
  assert.equal(addonPurchaseEnabled('competitor_monitoring'), false)
})

test('sandbox billing stays closed without test keys, production, or metering flag', () => {
  assert.equal(sandboxStripeKey({ STRIPE_SANDBOX_SECRET_KEY: 'sk_live_nope' }), null)
  assert.equal(sandboxStripeKey({ VERCEL_ENV: 'production', STRIPE_SANDBOX_SECRET_KEY: 'sk_test_ok' }), null)
  assert.equal(sandboxStripeKey({ STRIPE_SANDBOX_SECRET_KEY: 'sk_test_ok' }), 'sk_test_ok')
  assert.equal(packCheckoutEnabled({}), false)
  assert.equal(creditMeteringEnabled({}), false)
  assert.equal(creditMeteringEnabled({ DOUGHFORGE_CREDIT_METERING: 'true' }), true)
})

test('webhook signatures must match, and a paid pack grants credits only once', async () => {
  const payload = '{"id":"evt_1"}'
  const header = signStripePayload('whsec_test', payload, 1_800_000_000)
  assert.equal(verifyStripeSignature(payload, header, 'whsec_test', 1_800_000_000_000), true)
  assert.equal(verifyStripeSignature(payload, header, 'whsec_other', 1_800_000_000_000), false)
  assert.equal(verifyStripeSignature(payload, header, 'whsec_test', 1_800_000_000_000 + 301_000), false)

  const store = new MemoryBillingStore()
  await store.insertCheckout({
    id: 'chk_1', bakeryId, quantity: 1, chargeCents: 2000, credits: 100, status: 'open',
    stripeCheckoutId: 'cs_test_1', stripePaymentIntentId: 'pi_1', createdAt: now.toISOString(), updatedAt: now.toISOString(),
  })
  const event = {
    id: 'evt_paid',
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_test_1', mode: 'payment', payment_status: 'paid', amount_subtotal: 2000, currency: 'usd', payment_intent: 'pi_1', metadata: { doughforge_bakery: bakeryId, doughforge_checkout: 'chk_1' } } },
  }
  await processStripeEvent(store, event, now)
  await processStripeEvent(store, event, now)
  const wallet = await store.getWallet(bakeryId)
  assert.equal(wallet?.purchasedRemaining, 100)
  await processStripeEvent(store, {
    id: 'evt_refund',
    type: 'charge.refunded',
    data: { object: { id: 'ch_1', payment_intent: 'pi_1' } },
  }, now)
  assert.equal((await store.getWallet(bakeryId))?.purchasedRemaining, 0)
})
