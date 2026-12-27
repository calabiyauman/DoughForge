'use client'

import { useEffect, useRef, useState } from 'react'
import type { ConnectionState, ConnectionView } from '@/lib/connections/service'
import { squareRequest, type SquareReply } from './squareRequest'
import { SquareSync } from './SquareSync'

export interface LocationName {
  id: string
  name: string
}

function stateLabel(state: ConnectionState): string {
  switch (state) {
    case 'unavailable': return 'Not available yet'
    case 'paused': return 'Paused by DoughForge'
    case 'not-connected': return 'Not connected'
    case 'confirm': return 'Waiting for you to confirm'
    case 'connected': return 'Connected'
    case 'needs-reconnecting': return 'Needs reconnecting'
    case 'disconnecting': return 'Disconnect not finished'
    default: {
      const exhaustive: never = state
      return exhaustive
    }
  }
}

function resultMessage(result: string): string {
  switch (result) {
    case 'cancelled': return 'You cancelled in Square. Nothing was connected.'
    case 'expired': return 'That attempt ran out of time or was started in another session. Start again.'
    case 'failed': return 'Square didn’t complete the connection. Nothing was connected. Try again.'
    case 'in-use': return 'That Square account is already connected to another bakery in DoughForge. Disconnect it there first.'
    default: return ''
  }
}

const NOT_REVOKED = 'We deleted our access keys, but Square didn’t confirm that DoughForge’s access has ended. Remove DoughForge in your Square account too.'

export function SquareConnection({ view, locations, today, result }: { view: ConnectionView; locations: LocationName[]; today: string; result: string }) {
  const [current, setCurrent] = useState(view)
  const [consent, setConsent] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(resultMessage(result))
  const [status, setStatus] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const { bakeryId, state, canManage, canSync, pending } = current
  const testing = current.environment === 'sandbox' && state !== 'unavailable'

  // Drop the result from the address so a refresh doesn't repeat it.
  useEffect(() => {
    if (result) window.history.replaceState(null, '', window.location.pathname)
  }, [result])

  async function act(body: Record<string, unknown>, done: (data: SquareReply) => void) {
    setBusy(true)
    setError('')
    setStatus('')
    const { ok, data } = await squareRequest({ bakeryId, ...body })
    if (ok) done(data)
    else setError(data.error ?? 'That didn’t work.')
    // Leaving for Square keeps the button off until the page is gone.
    if (!ok || body.action !== 'start') setBusy(false)
  }

  function show(next: unknown, message: string) {
    setCurrent(next as ConnectionView)
    setConsent(false)
    setLeaving(false)
    setStatus(message)
    heading.current?.focus()
  }

  const connect = () => act({ action: 'start', consent }, ({ url }) => window.location.assign(String(url)))
  const confirm = () => act({ action: 'confirm', connectionId: pending?.connectionId }, ({ view: next, previousRevoked }) => show(
    next, previousRevoked ? 'Square is connected. No sales have been imported yet.' : `Square is connected. ${NOT_REVOKED.replace('your Square account', 'the previous Square account')}`,
  ))
  const cancel = () => act({ action: 'cancel', connectionId: pending?.connectionId }, ({ view: next, revoked }) => show(
    next, revoked ? 'Nothing was connected.' : `Nothing was connected. ${NOT_REVOKED}`,
  ))
  const disconnect = () => act({ action: 'disconnect' }, ({ view: next, revoked }) => show(
    next, revoked ? 'Square is disconnected and our access has ended. Imported sales are still here.' : `Square is disconnected. ${NOT_REVOKED}`,
  ))

  return (
    <section className="card" aria-label="Square">
      <h2 ref={heading} tabIndex={-1}>Square</h2>
      <p><strong>{stateLabel(state)}</strong>{current.accountName && state !== 'confirm' ? ` · ${current.accountName}` : ''}</p>
      {testing ? <p><strong>Test mode.</strong> This uses Square’s sandbox with made-up sales, not a real Square account. Anything you import is saved in this bakery, so use a test bakery.</p> : null}
      {error ? <p className="error" role="alert">{error}</p> : null}
      <p className="ok" role="status">{status}</p>

      {state === 'unavailable' ? (
        <p>For now, export your sales from Square as a CSV file and upload it.{canSync ? <> <a href="/workspace/sales/import">Upload a sales file</a></> : null}</p>
      ) : null}

      {state === 'confirm' && pending ? (
        <div>
          <h3>Is this your Square account?</h3>
          <p><strong>{pending.accountName}</strong></p>
          <p>Nothing is connected until you confirm.</p>
          <button type="button" disabled={busy} onClick={confirm}>Yes, connect this account</button>{' '}
          <button type="button" className="secondary" disabled={busy} onClick={cancel}>No, cancel</button>
        </div>
      ) : null}

      {canManage && (state === 'not-connected' || state === 'needs-reconnecting') ? (
        <div>
          <h3>What connecting allows</h3>
          <ul>
            <li><strong>We read</strong> your completed orders and refunds, and your business name and locations, including their contact details and hours. We can’t change anything in Square.</li>
            <li><strong>We store</strong> each item’s name, quantity, amount and date, so your forecasts and reports use real sales. We also store your Square account name and an encrypted access key. Contact details and hours are stored only if you import them in Business settings and confirm them.</li>
            <li><strong>We don’t store</strong> customer or payment details. Square can send them along with an order, and we discard them.</li>
            <li><strong>How long:</strong> the access key until you disconnect. Imported sales stay until the bakery is deleted. A record of connecting and syncing is kept for 24 months.</li>
          </ul>
          <label className="agree">
            <input type="checkbox" checked={consent} disabled={busy} onChange={(event) => setConsent(event.target.checked)} />
            <span>I’m allowed to share this Square account’s data, and I agree to DoughForge storing it as described here.</span>
          </label>
          <p><button type="button" disabled={busy || !consent} onClick={connect}>{state === 'needs-reconnecting' ? 'Reconnect Square' : 'Connect Square'}{testing ? ' (test)' : ''}</button></p>
        </div>
      ) : null}
      {!canManage && (state === 'not-connected' || state === 'needs-reconnecting') ? <p className="muted">Ask the bakery owner to connect Square.</p> : null}

      {state === 'connected' && canSync ? <SquareSync bakeryId={bakeryId} locations={locations} today={today} lastSync={current.lastSync} /> : null}

      {canManage && current.hasRecord && state !== 'confirm' ? (
        leaving ? (
          <div>
            <p>Disconnect Square? Syncing stops and our access key is deleted. Sales you already imported stay.</p>
            <button type="button" disabled={busy} onClick={disconnect}>{busy ? 'Disconnecting…' : 'Disconnect'}</button>{' '}
            <button type="button" className="secondary" disabled={busy} onClick={() => setLeaving(false)}>Keep connected</button>
          </div>
        ) : <p><button type="button" className="secondary" disabled={busy} onClick={() => setLeaving(true)}>Disconnect Square</button></p>
      ) : null}
    </section>
  )
}
