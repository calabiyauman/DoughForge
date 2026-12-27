'use client'

import { FormEvent, useState } from 'react'
import { typedCents } from '@/lib/workspace/typedNumber'
import type { Invoice } from '@/lib/workspace/types'

export function WorkspaceInvoiceList({ invoices, canWrite }: { invoices: Invoice[]; canWrite: boolean }) {
  const [items, setItems] = useState(invoices)
  const [amounts, setAmounts] = useState<Record<string, string>>({})
  const [error, setError] = useState('')

  async function onRecord(event: FormEvent, invoice: Invoice) {
    event.preventDefault()
    setError('')
    const amountCents = typedCents(amounts[invoice.id] ?? '')
    const response = await fetch(`/api/workspace/invoices/${invoice.id}/deposit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amountCents }),
    })
    const payload = await response.json()
    if (!response.ok) {
      setError(payload.error || 'Could not record the deposit.')
      return
    }
    setItems((current) => current.map((entry) => entry.id === invoice.id ? payload.invoice : entry))
    setAmounts((current) => ({ ...current, [invoice.id]: '' }))
  }

  return (
    <div>
      {error ? <p className="error" role="alert">{error}</p> : null}
      {items.length === 0 ? <div className="empty-state"><p>No invoices yet. One is created for you each time you confirm an order.</p></div> : null}
      <ul className="rows">
        {items.map((invoice) => (
          <li key={invoice.id}>
            <strong>{invoice.customerName}</strong> · {invoice.status} · total ${(invoice.totalCents / 100).toFixed(2)}
            <br />
            <span className="muted">
              {invoice.depositDueCents ? `Deposit due $${(invoice.depositDueCents / 100).toFixed(2)} · ` : ''}received ${(invoice.depositRecordedCents / 100).toFixed(2)} · still owed ${(invoice.balanceDueCents / 100).toFixed(2)}
            </span>
            {canWrite && invoice.status !== 'void' && invoice.balanceDueCents > 0 ? (
              <details>
              <summary>Record money received</summary>
              <form onSubmit={(event) => void onRecord(event, invoice)}>
                <label>Amount in dollars
                  <input
                    value={amounts[invoice.id] ?? ''}
                    onChange={(event) => setAmounts((current) => ({ ...current, [invoice.id]: event.target.value }))}
                    placeholder="0.00" inputMode="decimal" required
                  />
                </label>
                <div><button type="submit">Record deposit</button></div>
              </form>
              </details>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  )
}
