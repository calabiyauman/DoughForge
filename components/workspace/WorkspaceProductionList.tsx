'use client'

import { FormEvent, useState } from 'react'
import { useWorkspaceBackend } from '@/components/workspace/backend'
import { friendlyDate } from '@/lib/workspace/calendarDate'
import type { Location, ProductionList } from '@/lib/workspace/types'

export function WorkspaceProductionList({
  initial,
  locations,
}: {
  initial: ProductionList
  locations: Location[]
}) {
  const { request } = useWorkspaceBackend()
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
    const response = await request(`/api/workspace/production?${params.toString()}`)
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
        <label>Day<input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></label>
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
        {error ? <p className="error" role="alert">{error}</p> : null}
        <div className="buttons">
          <button type="submit" disabled={pending}>{pending ? 'Loading…' : 'Show list'}</button>
          <button type="button" className="secondary" onClick={() => window.print()}>Print list</button>
        </div>
      </form>
      <h3>{production.bakeryName} · {friendlyDate(production.date)}{production.locationName ? ` · ${production.locationName}` : ''}</h3>
      {production.items.length === 0 ? <p>No confirmed orders for this day. To see another day, change the date and choose Show list.</p> : (
        <ul>
          {production.items.map((item) => (
            <li key={item.catalogItemId}><strong>{item.quantity} × {item.name}</strong></li>
          ))}
        </ul>
      )}
      {production.missingRecipes.length > 0 ? (
        <p className="muted">Add a recipe to see the ingredients for: {production.missingRecipes.join(', ')}</p>
      ) : null}
      {production.ingredients.length > 0 ? <>
        <h3>Ingredients you’ll need</h3>
        <ul>
          {production.ingredients.map((need) => (
            <li key={need.ingredientId}>
              <strong>{need.quantityNeeded} {need.unit} {need.name}</strong>
              {' · '}
              {need.onHandQuantity} {need.unit} on hand
              {need.shortfall > 0 ? <strong> · short {need.shortfall} {need.unit}</strong> : ''}
            </li>
          ))}
        </ul>
      </> : null}
      {production.orders.length > 0 ? <>
        <h3>Orders</h3>
        <ul>
          {production.orders.map((order) => (
            <li key={order.id}>
              {order.customerName} · {order.fulfillment === 'pickup' ? 'pickup' : 'delivery'} · {order.locationName} · {order.status}
              <br />
              <span className="muted">{order.items.map((item) => `${item.quantity} × ${item.name}`).join(', ')}</span>
              {order.notes ? <><br /><span className="muted">{order.notes}</span></> : null}
            </li>
          ))}
        </ul>
      </> : null}
    </div>
  )
}
