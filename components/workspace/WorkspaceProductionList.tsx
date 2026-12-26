'use client'

import { FormEvent, useState } from 'react'
import type { Location, ProductionList } from '@/lib/workspace/types'

export function WorkspaceProductionList({
  initial,
  locations,
}: {
  initial: ProductionList
  locations: Location[]
}) {
  const [date, setDate] = useState(initial.date)
  const [locationId, setLocationId] = useState(initial.locationId)
  const [production, setProduction] = useState(initial)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    const params = new URLSearchParams({ date })
    if (locationId) params.set('locationId', locationId)
    const response = await fetch(`/api/workspace/production?${params.toString()}`)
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
        {locations.length > 1 ? (
          <label>Location
            <select value={locationId} onChange={(event) => setLocationId(event.target.value)}>
              <option value="">All locations</option>
              {locations.map((location) => (
                <option key={location.id} value={location.id}>{location.name} · {location.city}, {location.region}</option>
              ))}
            </select>
          </label>
        ) : null}
        {error ? <p className="error">{error}</p> : null}
        <div className="row">
          <button type="submit" disabled={pending}>{pending ? 'Loading…' : 'Show list'}</button>
          <button type="button" className="secondary" onClick={() => window.print()}>Print list</button>
        </div>
      </form>
      <p className="muted">{production.bakeryName} · {production.date} · {production.timezone} · {production.locationName}</p>
      {production.items.length === 0 ? <p className="muted">No confirmed or ready orders for this date.</p> : (
        <ul>
          {production.items.map((item) => (
            <li key={item.catalogItemId}><strong>{item.quantity} × {item.name}</strong></li>
          ))}
        </ul>
      )}
      {production.missingRecipes.length > 0 ? (
        <p className="muted">Missing recipes: {production.missingRecipes.join(', ')}</p>
      ) : null}
      {production.ingredients.length > 0 ? (
        <ul>
          {production.ingredients.map((need) => (
            <li key={need.ingredientId}>
              <strong>{need.quantityNeeded} {need.unit} {need.name}</strong>
              {' · '}
              on hand {need.onHandQuantity} {need.unit}
              {need.shortfall > 0 ? ` · short ${need.shortfall} ${need.unit}` : ''}
            </li>
          ))}
        </ul>
      ) : production.items.length > 0 ? <p className="muted">No scaled ingredient needs yet. Add kitchen recipes for these items.</p> : null}
      {production.orders.length > 0 ? (
        <ul>
          {production.orders.map((order) => (
            <li key={order.id}>
              {order.customerName} · {order.fulfillment} · {order.locationName} · {order.status}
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
