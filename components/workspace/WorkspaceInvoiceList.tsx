'use client'

import { FormEvent, useState } from 'react'
import type { Invoice } from '@/lib/workspace/types'

export function WorkspaceInvoiceList({ invoices, canWrite }: { invoices: Invoice[]; canWrite: boolean }) {
  const [items, setItems] = useState(invoices)
  const [amounts, setAmounts] = useState<Record<string, string>>({})
  const [error, setError] = useState('')

  async function onRecord(event: FormEvent, invoice: Invoice) {
    event.preventDefault()
    setError('')
    const amountCents = Math.round(Number(amounts[invoice.id] || '0') * 100)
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
      <p className="muted">Invoices are local bakery records. Recording a deposit notes money received outside DoughForge. No card is charged.</p>
      {error ? <p className="error">{error}</p> : null}
      {items.length === 0 ? <p className="muted">No invoices yet. Confirm a request to create one.</p> : null}
      <ul>
        {items.map((invoice) => (
          <li key={invoice.id}>
            <strong>{invoice.customerName}</strong> · {invoice.status} · total ${(invoice.totalCents / 100).toFixed(2)}
            <br />
            <span className="muted">
              Deposit due ${(invoice.depositDueCents / 100).toFixed(2)} · recorded ${(invoice.depositRecordedCents / 100).toFixed(2)} · balance ${(invoice.balanceDueCents / 100).toFixed(2)}
            </span>
            <br />
            <span className="muted">{invoice.note}</span>
            {canWrite && invoice.status !== 'void' && invoice.balanceDueCents > 0 ? (
              <form onSubmit={(event) => void onRecord(event, invoice)}>
                <label>Record amount received
                  <input
                    value={amounts[invoice.id] ?? ''}
                    onChange={(event) => setAmounts((current) => ({ ...current, [invoice.id]: event.target.value }))}
                    placeholder="0.00"
                  />
                </label>
                <button type="submit">Record deposit</button>
              </form>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  )
}
