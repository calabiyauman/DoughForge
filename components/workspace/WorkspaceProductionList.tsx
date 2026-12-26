'use client'

import { FormEvent, useState } from 'react'
import type { ProductionList } from '@/lib/workspace/types'

export function WorkspaceProductionList({ initial }: { initial: ProductionList }) {
  const [date, setDate] = useState(initial.date)
  const [production, setProduction] = useState(initial)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    const response = await fetch(`/api/workspace/production?date=${encodeURIComponent(date)}`)
    const payload = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(payload.error || 'Could not load the production list.')
      return
    }
    setProduction(payload.production)
  }

  return (
    <div className="production-list">
      <form onSubmit={onSubmit}>
        <label>Production date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></label>
        {error ? <p className="error">{error}</p> : null}
        <div className="row">
          <button type="submit" disabled={pending}>{pending ? 'Loading…' : 'Show list'}</button>
          <button type="button" className="secondary" onClick={() => window.print()}>Print list</button>
        </div>
      </form>
      <p className="muted">{production.bakeryName} · {production.date} · {production.timezone}</p>
      {production.items.length === 0 ? <p className="muted">No confirmed or ready orders for this date.</p> : (
        <ul>
          {production.items.map((item) => (
            <li key={item.catalogItemId}><strong>{item.quantity} × {item.name}</strong></li>
          ))}
        </ul>
      )}
      {production.orders.length > 0 ? (
        <ul>
          {production.orders.map((order) => (
            <li key={order.id}>
              {order.customerName} · {order.fulfillment} · {order.status}
              <br />
              <span className="muted">{order.items.map((item) => `${item.quantity} × ${item.name}`).join(', ')}</span>
              {order.notes ? <><br /><span className="muted">{order.notes}</span></> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
