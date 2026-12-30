'use client'

import { useState, type FormEvent } from 'react'
import { useSave } from '@/components/workspace/useSave'
import { paymentLinks, shownHandle } from '@/lib/payments/handles'
import type { BakeryPaymentHandles } from '@/lib/workspace/types'

const shown = ({ venmo, cashApp }: BakeryPaymentHandles) => ({ venmo: shownHandle('venmo', venmo), cashApp: shownHandle('cashApp', cashApp) })

export function PaymentHandlesForm({ bakeryId, handles }: { bakeryId: string; handles: BakeryPaymentHandles }) {
  const { save, pending, error } = useSave()
  const [draft, setDraft] = useState(() => shown(handles))
  const [saved, setSaved] = useState(handles)
  const [done, setDone] = useState(false)
  const links = paymentLinks(saved)

  function change(next: Partial<BakeryPaymentHandles>) {
    setDraft(current => ({ ...current, ...next }))
    setDone(false)
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setDone(false)
    const result = await save<{ payments: BakeryPaymentHandles }>('PATCH', '/api/workspace/payments', { bakeryId, ...draft })
    if (!result) return
    setSaved(result.payments)
    setDraft(shown(result.payments))
    setDone(true)
  }

  return (
    <form onSubmit={onSubmit}>
      <p>Customers see these after you confirm an order. You still record the money you receive in Invoices and deposits.</p>
      <div className="row">
        <label>Venmo username
          <input value={draft.venmo} onChange={event => change({ venmo: event.target.value })} placeholder="@your-bakery" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={300} />
        </label>
        <label>Cash App $cashtag
          <input value={draft.cashApp} onChange={event => change({ cashApp: event.target.value })} placeholder="$yourbakery" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={300} />
        </label>
      </div>
      <p className="muted">Use a Venmo business profile or a Cash App account set up for business. Leave a field empty to stop offering it.</p>
      {links.length ? (
        <p>{links.map((link, index) => (
          <span key={link.service}>{index ? ' · ' : ''}<a href={link.url} target="_blank" rel="noopener noreferrer">Check {link.handle} on {link.name}</a></span>
        ))}</p>
      ) : null}
      {error ? <p className="error" role="alert">{error}</p> : null}
      {done ? <p className="ok" role="status">Payment options saved.</p> : null}
      <div><button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save payment options'}</button></div>
    </form>
  )
}
