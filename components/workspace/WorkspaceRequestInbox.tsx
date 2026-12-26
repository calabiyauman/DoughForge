'use client'

import { useState } from 'react'
import type { FulfillmentType, RequestStatus, ShopRequest } from '@/lib/workspace/types'

function readyLabel(fulfillment: FulfillmentType): string {
  switch (fulfillment) {
    case 'pickup':
      return 'Ready for pickup'
    case 'local_delivery':
      return 'Ready for delivery'
    default: {
      const exhaustive: never = fulfillment
      return exhaustive
    }
  }
}

function nextActions(request: ShopRequest): Array<{ status: RequestStatus; label: string; secondary?: boolean }> {
  switch (request.status) {
    case 'waitlisted':
      return [
        { status: 'requested', label: 'Move to requests' },
        { status: 'declined', label: 'Decline', secondary: true },
      ]
    case 'requested':
      return [
        { status: 'confirmed', label: 'Confirm' },
        { status: 'declined', label: 'Decline', secondary: true },
      ]
    case 'confirmed':
      return [
        { status: 'ready', label: readyLabel(request.fulfillment) },
        { status: 'declined', label: 'Decline', secondary: true },
      ]
    case 'ready':
      return [{ status: 'completed', label: 'Mark completed' }]
    case 'completed':
    case 'declined':
      return []
    default: {
      const exhaustive: never = request.status
      return exhaustive
    }
  }
}

export function WorkspaceRequestInbox({ requests, canWrite }: { requests: ShopRequest[]; canWrite: boolean }) {
  const [items, setItems] = useState(requests)
  const [error, setError] = useState('')

  async function setStatus(id: string, status: RequestStatus) {
    setError('')
    const response = await fetch(`/api/workspace/requests/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    })
    const payload = await response.json()
    if (!response.ok) {
      setError(payload.error || 'Could not update the request.')
      return
    }
    setItems((current) => current.map((request) => request.id === id ? payload.request : request))
    window.location.reload()
  }

  return (
    <div>
      {error ? <p className="error">{error}</p> : null}
      {items.length === 0 ? <p className="muted">No shop requests yet.</p> : null}
      <ul>
        {items.map((request) => (
          <li key={request.id}>
            <strong>{request.customerName}</strong> · {request.status} · {request.preferredDate} · {request.fulfillment}{request.locationName ? ` · ${request.locationName}` : ''}
            <br />
            <span className="muted">{request.email}{request.phone ? ` · ${request.phone}` : ''}</span>
            <br />
            {request.items.map((item) => `${item.quantity} × ${item.name}`).join(', ')}
            {' · '}
            ${(request.estimatedSubtotalCents / 100).toFixed(2)}
            {request.notes ? <><br /><span className="muted">{request.notes}</span></> : null}
            {canWrite && nextActions(request).length > 0 ? (
              <div className="row">
                {nextActions(request).map((action) => (
                  <button
                    key={action.status}
                    type="button"
                    className={action.secondary ? 'secondary' : undefined}
                    onClick={() => void setStatus(request.id, action.status)}
                  >
                    {action.label}
                  </button>
                ))}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  )
}
