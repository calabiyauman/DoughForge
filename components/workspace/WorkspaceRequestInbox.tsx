'use client'

import { useState, type ReactNode } from 'react'
import { useWorkspaceBackend } from '@/components/workspace/backend'
import { OrderEmailPreview } from '@/components/workspace/OrderEmailPreview'
import { PaymentLinks } from '@/components/workspace/PaymentLinks'
import { emailKind, type EmailKind, type EmailPreview, type EmailStatus } from '@/lib/orderEmail/types'
import type { StaffPayment } from '@/lib/payments/handles'
import { friendlyDate } from '@/lib/workspace/calendarDate'
import { orderReference } from '@/lib/workspace/orderReference'
import type { FulfillmentType, Invoice, RequestStatus, ShopRequest } from '@/lib/workspace/types'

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

function statusLabel(status: RequestStatus): string {
  switch (status) {
    case 'requested': return 'New'
    case 'waitlisted': return 'Waitlisted'
    case 'confirmed': return 'Confirmed'
    case 'ready': return 'Ready'
    case 'completed': return 'Completed'
    case 'declined': return 'Declined'
    default: {
      const exhaustive: never = status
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

// change: the order still has to move to this status. Otherwise only the email is sent.
type Review = { id: string; kind: EmailKind; change: boolean; email: EmailPreview }

type InboxProps = {
  requests: ShopRequest[]
  canWrite: boolean
  canMarkReady: boolean
  emailOn: boolean
  emailResults: Record<string, EmailStatus>
  payments?: Record<string, StaffPayment>
  invoices?: Invoice[]
}

export function WorkspaceRequestInbox({ requests, canWrite, canMarkReady, emailOn, emailResults, payments = {}, invoices = [] }: InboxProps) {
  const { request: call, refresh } = useWorkspaceBackend()
  const [items, setItems] = useState(requests)
  const [error, setError] = useState('')
  const [review, setReview] = useState<Review | null>(null)
  const [busy, setBusy] = useState(false)

  function available(request: ShopRequest) {
    return nextActions(request).filter(({ status }) => canWrite || (canMarkReady && status === 'ready'))
  }

  async function save(url: string, method: 'PATCH' | 'POST', body: object) {
    setError('')
    setBusy(true)
    try {
      const response = await call(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const payload = await response.json()
      if (!response.ok) {
        setError(payload.error || 'Could not update the request.')
        setReview(null)
        return
      }
      if (payload.request) setItems((current) => current.map((request) => request.id === payload.request.id ? payload.request : request))
      if (refresh) refresh()
      else window.location.reload()
    } catch {
      setError('The result could not be checked. Reload the page before trying again.')
      setReview(null)
    } finally {
      setBusy(false)
    }
  }

  function setStatus(id: string, status: RequestStatus, emailFingerprint?: string) {
    return save(`/api/workspace/requests/${id}`, 'PATCH', { status, emailFingerprint })
  }

  async function reviewEmail(id: string, kind: EmailKind, change: boolean) {
    setError('')
    setBusy(true)
    let email: EmailPreview = { available: false, message: 'The email preview could not be loaded, so no email will be sent.' }
    try {
      const response = await call(`/api/workspace/requests/${id}/email?kind=${kind}`, { cache: 'no-store' })
      const payload = await response.json()
      if (response.ok) email = payload.preview
    } catch { /* The message above already says no email will be sent. */ }
    setReview({ id, kind, change, email })
    setBusy(false)
  }

  function choose(id: string, status: RequestStatus) {
    const kind = emailKind(status)
    void (kind && emailOn ? reviewEmail(id, kind, true) : setStatus(id, status))
  }

  function send({ id, kind, change, email }: Review) {
    if (!email.available) return
    void (change ? setStatus(id, kind, email.fingerprint) : save(`/api/workspace/requests/${id}/email`, 'POST', {
      kind, fingerprint: email.fingerprint, acceptDuplicate: emailResults[`${id}:${kind}`]?.state === 'unknown',
    }))
  }

  function emailLine(request: ShopRequest) {
    const kind = emailKind(request.status)
    const result = kind && emailResults[`${request.id}:${kind}`]
    if (!kind || (!result && !emailOn)) return null
    const maySend = emailOn && (kind === 'ready' ? canMarkReady : canWrite) && (!result || result.state === 'failed' || result.state === 'unknown')
    return (
      <div className="email-actions">
        <span className={result?.state === 'failed' || result?.state === 'unknown' ? 'error' : 'muted'}>
          {kind === 'ready' ? 'Ready' : 'Confirmation'} email: {result?.message ?? 'not sent.'}
        </span>
        {maySend && review?.id !== request.id ? (
          <button type="button" className="secondary" disabled={busy} onClick={() => void reviewEmail(request.id, kind, false)}>
            {result ? 'Review and send again' : 'Review email'}
          </button>
        ) : null}
      </div>
    )
  }

  function reviewPanel(current: Review) {
    const label = current.kind === 'ready' ? 'Mark ready' : 'Confirm order'
    return (
      <div>
        <OrderEmailPreview email={current.email} />
        <div className="email-actions">
          {current.email.available ? (
            <button type="button" disabled={busy} onClick={() => send(current)}>{current.change ? `${label} and send email` : 'Send email'}</button>
          ) : null}
          {current.change ? (
            <button type="button" disabled={busy} className={current.email.available ? 'secondary' : undefined} onClick={() => void setStatus(current.id, current.kind)}>
              {label} without email
            </button>
          ) : null}
          <button type="button" className="secondary" disabled={busy} onClick={() => setReview(null)}>Cancel</button>
        </div>
      </div>
    )
  }

  const inGroup = (...statuses: RequestStatus[]) => items.filter(({ status }) => statuses.includes(status))
  const groups: Array<{ title: string; orders: ShopRequest[] }> = [
    { title: 'Waiting for your reply', orders: inGroup('requested', 'waitlisted') },
    { title: 'Coming up', orders: inGroup('confirmed', 'ready').sort((a, b) => a.preferredDate.localeCompare(b.preferredDate)) },
  ]
  const finished = inGroup('completed', 'declined')

  function list(orders: ShopRequest[]): ReactNode {
    return (
      <ul className="rows">
        {orders.map((request) => (
          <li key={request.id}>
            <strong>{request.customerName}</strong> · {statusLabel(request.status)} · {request.fulfillment === 'pickup' ? 'Pickup' : 'Delivery'} {friendlyDate(request.preferredDate)}{request.locationName ? ` · ${request.locationName}` : ''}
            {request.pickupWindow ? ` · ${request.pickupWindow}` : ''}
            <br />
            <span className="muted">Order {orderReference(request.id)}</span>
            {' · '}
            <span className="muted">{request.email}{request.phone ? ` · ${request.phone}` : ''}</span>
            <br />
            {request.items.map((item) => `${item.quantity} × ${item.name}`).join(', ')}
            {' · '}
            ${(request.estimatedSubtotalCents / 100).toFixed(2)}
            {request.notes ? <><br /><span className="muted">{request.notes}</span></> : null}
            {invoices.filter(invoice => invoice.requestId === request.id).map(invoice => <p key={invoice.id} className="muted">
              {invoice.status === 'recorded_paid' ? 'Payment recorded in full' : invoice.status === 'void' ? 'Invoice void' : invoice.depositRecordedCents > 0 ? 'Partial payment recorded' : 'Payment not yet recorded'}
              {invoice.status !== 'recorded_paid' && invoice.status !== 'void' ? ` · Balance $${(invoice.balanceDueCents / 100).toFixed(2)}` : ''}
            </p>)}
            {emailLine(request)}
            {(['pickup_reminder_before', 'pickup_reminder_day'] as const).map(kind => emailResults[`${request.id}:${kind}`] ? <p className="muted" key={kind}>
              {kind === 'pickup_reminder_before' ? 'Day-before reminder' : 'Pickup-day reminder'}: {emailResults[`${request.id}:${kind}`].message}
            </p> : null)}
            {payments[request.id] ? <PaymentLinks {...payments[request.id]} /> : null}
            {review?.id === request.id ? reviewPanel(review) : available(request).length > 0 ? (
              <div className="email-actions">
                {available(request).map((action) => (
                  <button
                    key={action.status}
                    type="button"
                    className={action.secondary ? 'secondary' : undefined}
                    disabled={busy}
                    onClick={() => choose(request.id, action.status)}
                  >
                    {action.label}
                  </button>
                ))}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    )
  }

  return (
    <div>
      {error ? <p className="error" role="alert">{error}</p> : null}
      {items.length === 0 ? (
        <div className="empty-state"><p>No orders yet. When someone sends a request from your shop, it appears here for you to confirm or decline.</p>{canWrite ? <p>Want to try it? Edit a product, turn on “Show this on my public shop”, then order it from your shop as a customer would.</p> : null}</div>
      ) : null}
      {groups.map(({ title, orders }) => orders.length ? <div key={title}><h3>{title} ({orders.length})</h3>{list(orders)}</div> : null)}
      {finished.length ? <details className="quiet"><summary>Finished orders ({finished.length})</summary>{list(finished)}</details> : null}
      {emailOn || !items.length ? null : <p className="muted">Order emails are turned off, so customers aren’t emailed when you confirm an order or mark it ready.</p>}
    </div>
  )
}
