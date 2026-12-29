import assert from 'node:assert/strict'
import test from 'node:test'
import { MemoryBillingStore } from '@/lib/billing/memoryStore'
import { MongoBillingStore } from '@/lib/billing/mongoStore'
import { refreshWalletPeriod, reserveCredits } from '@/lib/billing/ledger'
import { getBakeryBilling, updateBakeryBudget } from '@/lib/billing/service'
import type { BillingStore } from '@/lib/billing/store'
import { WorkspaceForbiddenError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { bakeryFor, setRole, stores } from '../helpers/assistantFixture'
import { FakeMongo } from '../helpers/FakeMongo'

const billingStores: Array<[string, () => Promise<BillingStore>]> = [
  ['memory billing', async () => new MemoryBillingStore()],
  ['Mongo billing (fake)', async () => {
    const store = new MongoBillingStore(new FakeMongo().db)
    await store.ensureIndexes()
    return store
  }],
]

for (const [storeName, open] of stores) {
  for (const [billingName, openBilling] of billingStores) {
    test(`${storeName} + ${billingName}: owners change the budget, other roles cannot, and bakeries stay isolated`, async () => {
      const store = await open()
      const billing = await openBilling()
      const first = await bakeryFor(store)
      const second = await bakeryFor(store, 'rival')
      await refreshWalletPeriod(billing, first.bakery.id, 'cottage', '2026-05-01T00:00:00.000Z', new Date('2026-05-01T00:00:00.000Z'))
      const view = await getBakeryBilling(store, billing, first.actor)
      assert.equal(view.billing.extraSpendLimitCents, 0)
      assert.equal(view.billing.includedRemaining, 200)
      assert.equal(view.addons.competitor_monitoring, false)

      await setRole(store, first.membership, 'manager')
      await assert.rejects(updateBakeryBudget(store, billing, first.actor, { extraSpendLimitCents: 4000, monthlyUsageCap: null }), WorkspaceForbiddenError)
      await setRole(store, first.membership, 'employee')
      const employeeView = await getBakeryBilling(store, billing, first.actor)
      assert.equal(employeeView.billing.canChangeBudget, false)
      await setRole(store, first.membership, 'owner')

      const updated = await updateBakeryBudget(store, billing, first.actor, { extraSpendLimitCents: 4000, monthlyUsageCap: 50 })
      assert.equal(updated.billing.extraSpendLimitCents, 4000)
      assert.equal(updated.billing.monthlyUsageCap, 50)

      await refreshWalletPeriod(billing, second.bakery.id, 'professional', '2026-05-01T00:00:00.000Z', new Date('2026-05-01T00:00:00.000Z'))
      await reserveCredits(billing, first.bakery.id, 'first-job', 'business_question')
      const rival = await getBakeryBilling(store, billing, second.actor)
      assert.equal(rival.billing.includedRemaining, 600)
      assert.equal((await billing.getWallet(first.bakery.id))?.includedRemaining, 199)

      await billing.insertCheckout({
        id: 'open-pack', bakeryId: first.bakery.id, quantity: 1, chargeCents: 2000, credits: 100, status: 'open',
        stripeCheckoutId: `cs_${first.bakery.id}`, stripePaymentIntentId: '', createdAt: '2026-05-02T00:00:00.000Z', updatedAt: '2026-05-02T00:00:00.000Z',
      })
      await assert.rejects(
        updateBakeryBudget(store, billing, first.actor, { extraSpendLimitCents: 0, monthlyUsageCap: 50 }),
        WorkspaceValidationError
      )
    })
  }
}
