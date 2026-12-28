import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ADDON_CATALOG, PLAN_CATALOG, SANDBOX_CATALOG_PRICES,
  CREDIT_COSTS, CREDIT_PACK_SIZE, CREDIT_PACK_PRICE_CENTS,
  calculateDebit, includedCredits, plans, quoteUsage,
} from '../lib/billing/sandboxCatalog'

test('monthly and annual prices retain the approved totals and monthly allowances', () => {
  assert.deepEqual(PLAN_CATALOG.map(p => [p.monthly.amountCents, p.annual.amountCents, p.creditsPerMonth]), [
    [7900, 79000, 200], [17900, 179000, 600], [29900, 299000, 1200],
  ])
  for (const plan of PLAN_CATALOG) {
    assert.equal(plans.find(p => p.id === plan.annual.priceId)?.creditsPerMonth, plan.creditsPerMonth)
    assert.equal(includedCredits(plan.key), plan.creditsPerMonth)
  }
})

test('all eleven sandbox price IDs are distinct, with a one-time paid credit pack', () => {
  assert.equal(SANDBOX_CATALOG_PRICES.length, 11)
  assert.equal(new Set(SANDBOX_CATALOG_PRICES.map(p => p.id)).size, 11)
  assert.deepEqual(ADDON_CATALOG.map(p => [p.amountCents, p.interval]), [
    [2000, null], [2900, 'month'], [4900, 'month'], [4900, 'month'], [7900, 'month'],
  ])
  assert.equal(CREDIT_PACK_SIZE, 100)
  assert.equal(CREDIT_PACK_PRICE_CENTS, 2000)
})

test('cost schedule, exact usage estimate, and validation', () => {
  assert.deepEqual(Object.values(CREDIT_COSTS), [1, 2, 3, 5, 10, 15, 20])
  assert.deepEqual(quoteUsage('professional', 800), { included: 600, usedCredits: 800, additional: 200, additionalCents: 4000 })
  assert.equal(quoteUsage('cottage', 199).additionalCents, 0)
  assert.equal(quoteUsage('multi_location', 1200).additionalCents, 0)
  assert.throws(() => quoteUsage('professional', -1))
  assert.throws(() => quoteUsage('professional', 0.5))
  assert.throws(() => quoteUsage('professional', Number.MAX_SAFE_INTEGER))
})

test('debit consumes included credits first and then purchased credits', () => {
  const wallet = { included: 2, purchased: 10 }
  assert.deepEqual(calculateDebit(wallet, 'marketing_image'), {
    allowed: true, cost: 5, fromIncluded: 2, fromPurchased: 3,
    wallet: { included: 0, purchased: 7 },
  })
  assert.deepEqual(wallet, { included: 2, purchased: 10 })
  assert.deepEqual(calculateDebit({ included: 3, purchased: 0 }, 'recipe_development').wallet, { included: 0, purchased: 0 })
})

test('insufficient credits never debit or authorize overages', () => {
  const wallet = { included: 2, purchased: 1 }
  assert.deepEqual(calculateDebit(wallet, 'marketing_image'), { allowed: false, cost: 5, shortfall: 2, wallet })
  assert.throws(() => calculateDebit({ included: -5, purchased: 10 }, 'marketing_image'))
  assert.throws(() => calculateDebit({ included: 2, purchased: 0.5 }, 'social_post'))
})
