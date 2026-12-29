'use client'

import { useState } from 'react'
import { useSave } from '@/components/workspace/useSave'
import { useWorkspaceBackend } from '@/components/workspace/backend'
import type { BakeryBillingView } from '@/lib/billing/types'

function dollars(cents: number) {
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`
}

export function WorkspaceBillingForm({ billing }: { billing: BakeryBillingView }) {
  const { save, pending, error } = useSave()
  const { request } = useWorkspaceBackend()
  const [limit, setLimit] = useState(String(billing.extraSpendLimitCents / 100))
  const [cap, setCap] = useState(billing.monthlyUsageCap == null ? '' : String(billing.monthlyUsageCap))
  const [quantity, setQuantity] = useState('1')
  const [confirm, setConfirm] = useState(false)
  const [packError, setPackError] = useState('')

  async function saveBudget() {
    const extraSpendLimitCents = Math.round(Number(limit) * 100)
    const monthlyUsageCap = cap.trim() === '' ? null : Number(cap)
    await save('PATCH', '/api/workspace/billing/budget', { extraSpendLimitCents, monthlyUsageCap })
  }

  async function buyPacks() {
    setPackError('')
    const response = await request('/api/workspace/billing/packs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quantity: Number(quantity), confirm }),
    })
    const payload = await response.json().catch(() => null) as { url?: string; error?: string } | null
    if (!response.ok || !payload?.url) {
      setPackError(payload?.error || 'Checkout could not start. Try again.')
      return
    }
    window.location.assign(payload.url)
  }

  return (
    <div className="space-y-6">
      <section>
        <h2>This month</h2>
        <p>{billing.planName ? `${billing.planName} plan` : 'No paid plan is recorded yet.'} Included credits refresh each month, including on an annual plan. Unused included credits do not carry over. Bought credits stay until they are used.</p>
        <ul>
          <li>Included credits left: {billing.includedRemaining} of {billing.includedAllowance || 0}</li>
          <li>Bought credits left: {billing.purchasedRemaining}</li>
          <li>Credits used this month: {billing.periodUsed}</li>
          <li>Extra spending limit: {dollars(billing.extraSpendLimitCents)}</li>
          <li>Already spent or in checkout: {dollars(billing.periodPackSpendCents)}</li>
        </ul>
        {billing.lowBalance && <p>Credit balance is low. An owner can buy a prepaid pack if the spending limit allows it.</p>}
        {billing.suspended && <p>AI work is paused because a refunded pack left the bought-credit balance below zero.</p>}
        {!billing.meteringEnabled && <p>AI credit use is shown here, and it is not deducted yet.</p>}
      </section>

      {billing.canChangeBudget ? (
        <section>
          <h2>Spending limit</h2>
          <p>The default extra spending limit is $0. Packs cost $20 for 100 credits. Nothing is charged automatically.</p>
          <label htmlFor="billing-spend-limit">
            Monthly extra spending limit, in dollars
            <input id="billing-spend-limit" value={limit} onChange={event => setLimit(event.target.value)} inputMode="decimal" />
          </label>
          <label htmlFor="billing-usage-cap">
            Optional monthly usage cap, in credits
            <input id="billing-usage-cap" value={cap} onChange={event => setCap(event.target.value)} inputMode="numeric" />
          </label>
          <button type="button" onClick={() => void saveBudget()} disabled={pending}>Save limit</button>
          {error && <p>{error}</p>}
        </section>
      ) : (
        <p>Only the bakery owner can change the spending limit or buy credits.</p>
      )}

      {billing.canChangeBudget && (
        <section>
          <h2>Buy credits</h2>
          <p>100 credits cost $20. Credits are added after payment is confirmed, not when you return from checkout.</p>
          {!billing.packCheckoutEnabled && <p>Pack checkout is not available on this site yet.</p>}
          <label htmlFor="billing-pack-quantity">
            Packs
            <input id="billing-pack-quantity" value={quantity} onChange={event => setQuantity(event.target.value)} inputMode="numeric" />
          </label>
          <label htmlFor="billing-pack-confirm">
            <input id="billing-pack-confirm" type="checkbox" checked={confirm} onChange={event => setConfirm(event.target.checked)} />
            I want to buy these prepaid packs.
          </label>
          <button type="button" onClick={() => void buyPacks()} disabled={!billing.packCheckoutEnabled || pending}>Buy packs</button>
          {packError && <p>{packError}</p>}
        </section>
      )}

      <section>
        <h2>Recent credit activity</h2>
        {billing.activity.length === 0 ? <p>No credit activity yet.</p> : (
          <ul>
            {billing.activity.map(entry => (
              <li key={entry.id}>{entry.createdAt.slice(0, 10)} · {entry.kind.replace(/_/g, ' ')} · {entry.credits} credits</li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
