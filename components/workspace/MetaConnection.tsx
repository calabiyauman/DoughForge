'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import type { SavedOnConnect } from '@/lib/business-settings/metaDetails'
import type { MetaId } from '@/lib/connections/meta'
import type { Reconnect } from '@/lib/connections/reconnect'
import type { ConnectionState, ConnectionView } from '@/lib/connections/service'
import { fields } from '@/public/business-settings/profile.js'
import styles from './reconnect.module.css'
import { ReconnectIcon, reconnectDay } from './ReconnectIcon'

type Reply = { url?: string; view?: ConnectionView; revoked?: boolean; previousRevoked?: boolean; stored?: SavedOnConnect; error?: string }

const COPY: Record<MetaId, { name: string; reads: string; remove: string; needs: string }> = {
  facebook: {
    name: 'Facebook',
    reads: 'the Pages you choose in Facebook, and their business details: name, description, business type, phone, email, address, hours, products, website and linked Instagram username.',
    remove: 'Remove DoughForge under Apps and websites in your Facebook settings too.',
    needs: 'You’ll need to manage your bakery’s Facebook Page.',
  },
  instagram: {
    name: 'Instagram',
    reads: 'your Instagram profile’s name, username, bio and website.',
    remove: 'Remove DoughForge under Website permissions, Apps and websites in your Instagram settings too.',
    needs: 'You’ll need an Instagram business or creator account.',
  },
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

function resultMessage(name: string, result: string): string {
  switch (result) {
    case 'cancelled': return `You cancelled in ${name}. Nothing was connected.`
    case 'expired': return 'That attempt ran out of time or was started in another session. Start again.'
    case 'failed': return `${name} didn’t complete the connection. Nothing was connected. Try again and allow every permission it asks for.`
    case 'in-use': return `That ${name} account is already connected to another bakery in DoughForge. Disconnect it there first.`
    default: return ''
  }
}

function storedMessage(name: string, stored: SavedOnConnect | undefined): string {
  if (!stored?.saved) return `${name} is connected, but we couldn’t save its details. Try importing them in Business details.`
  if (stored.pages > 1) return `${name} is connected and we saved the details of ${stored.pages} Pages. Choose one in Business details.`
  if (!stored.filled) return `${name} is connected and we saved its details.`
  return `${name} is connected and we saved its details. We filled in ${stored.filled} empty ${stored.filled === 1 ? 'field' : 'fields'} in Business details.`
}

function reconnectText({ by, state }: Reconnect, timeZone: string): string {
  switch (state) {
    case 'fine': return `Reconnect by ${reconnectDay(by, timeZone)}. This is needed every 60 days.`
    case 'soon': return `Reconnect soon, by ${reconnectDay(by, timeZone)}.`
    case 'due': return 'Your connection has expired. Reconnect to keep your details up to date.'
    default: {
      const exhaustive: never = state
      return exhaustive
    }
  }
}

function SavedDetails({ details, timeZone }: { details: NonNullable<ConnectionView['details']>; timeZone: string }) {
  const labels = fields as Record<string, readonly (string | number)[]>
  return (
    <details className={styles.saved}>
      <summary>Saved details from {reconnectDay(details.at, timeZone)}</summary>
      {details.profiles.map((profile, index) => (
        <div key={index}>
          {details.profiles.length > 1 ? <strong>{profile.name}</strong> : null}
          <dl>
            {profile.found.map(({ key, value }) => (
              <div key={`${key}:${value}`} className={styles.pair}>
                <dt>{labels[key]?.[0] ?? key}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </details>
  )
}

export function MetaConnection({ provider, view, result, timeZone }: { provider: MetaId; view: ConnectionView; result: string; timeZone: string }) {
  const { name, reads, remove, needs } = COPY[provider]
  const router = useRouter()
  const [current, setCurrent] = useState(view)
  const [consent, setConsent] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [early, setEarly] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(resultMessage(name, result))
  const [status, setStatus] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const { bakeryId, state, canManage, canSync, pending, reconnect, details } = current
  const notRevoked = `We deleted our access keys. ${remove}`

  useEffect(() => {
    if (result) window.history.replaceState(null, '', `${window.location.pathname}#${provider}`)
  }, [result, provider])

  async function act(action: string, done: (data: Reply) => void) {
    setBusy(true)
    setError('')
    setStatus('')
    try {
      const response = await fetch(`/api/workspace/connections/${provider}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bakeryId, action, consent, connectionId: pending?.connectionId }),
      })
      const data = await response.json() as Reply
      if (!response.ok) setError(data.error ?? 'That didn’t work.')
      else {
        done(data)
        if (action === 'start') return
      }
    } catch {
      setError('We couldn’t reach DoughForge. Check your connection and refresh the page.')
    }
    setBusy(false)
  }

  function show(next: ConnectionView | undefined, message: string) {
    if (next) setCurrent(next)
    setConsent(false)
    setLeaving(false)
    setEarly(false)
    setStatus(message)
    heading.current?.focus()
    // Updates the reminder in the menu.
    router.refresh()
  }

  const connect = () => act('start', ({ url }) => window.location.assign(String(url)))
  const confirm = () => act('confirm', ({ view: next, previousRevoked, stored }) => show(
    next, `${storedMessage(name, stored)}${previousRevoked ? '' : ` Remove DoughForge from the previous ${name} account’s settings too.`}`,
  ))
  const cancel = () => act('cancel', ({ view: next, revoked }) => show(next, revoked ? 'Nothing was connected.' : `Nothing was connected. ${notRevoked}`))
  const disconnect = () => act('disconnect', ({ view: next, revoked }) => show(
    next, revoked ? `${name} is disconnected and our access has ended. Details added to Business details are still there.` : `${name} is disconnected. ${notRevoked}`,
  ))

  const reconnecting = state === 'needs-reconnecting' || (state === 'connected' && early)

  return (
    <section className="card" id={provider} aria-label={name}>
      <h2 ref={heading} tabIndex={-1}>{name}</h2>
      <p><strong>{stateLabel(state)}</strong>{current.accountName && state !== 'confirm' ? ` · ${current.accountName}` : ''}</p>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <p className="ok" role="status">{status}</p>

      {state === 'unavailable' ? <p>For now, paste your {name} details into <a href="/workspace/settings">Business details</a>.</p> : null}

      {reconnect && state !== 'confirm' ? (
        <p className={styles.when}><ReconnectIcon state={reconnect.state} /><span>{reconnectText(reconnect, timeZone)}</span></p>
      ) : null}
      {details && state !== 'confirm' ? <SavedDetails details={details} timeZone={timeZone} /> : null}

      {state === 'confirm' && pending ? (
        <div>
          <h3>Is this your {name} account?</h3>
          <p><strong>{pending.accountName}</strong></p>
          <p>Nothing is connected until you confirm.</p>
          <button type="button" disabled={busy} onClick={confirm}>{busy ? 'Connecting…' : 'Yes, connect this account'}</button>{' '}
          <button type="button" className="secondary" disabled={busy} onClick={cancel}>No, cancel</button>
        </div>
      ) : null}

      {canManage && (state === 'not-connected' || reconnecting) ? (
        <div>
          <h3>What connecting allows</h3>
          <ul>
            <li><strong>We read</strong> {reads} We can’t post or change anything in {name}.</li>
            <li><strong>We store</strong> those details, your {name} account name and an encrypted access key. We fill in empty fields in Business details and leave anything you’ve already entered as it is.{provider === 'facebook' ? ' Your address is added only if you choose to import it.' : ''}</li>
            <li><strong>We don’t read</strong> your posts, messages or followers.</li>
            <li><strong>How long:</strong> the access key and saved details until you disconnect. You’ll reconnect every 60 days, and we’ll remind you a week before. A record of connecting is kept for 24 months.</li>
          </ul>
          <p>{needs}</p>
          <label className="agree">
            <input type="checkbox" checked={consent} disabled={busy} onChange={(event) => setConsent(event.target.checked)} />
            <span>I’m allowed to share this {name} account’s data, and I agree to DoughForge storing it as described here.</span>
          </label>
          <p>
            <button type="button" disabled={busy || !consent} onClick={connect}>{reconnecting ? `Reconnect ${name}` : `Connect ${name}`}</button>
            {early ? <> <button type="button" className="secondary" disabled={busy} onClick={() => setEarly(false)}>Not now</button></> : null}
          </p>
        </div>
      ) : null}
      {!canManage && (state === 'not-connected' || state === 'needs-reconnecting') ? <p className="muted">Ask the bakery owner to connect {name}.</p> : null}

      {state === 'connected' && canSync ? (
        <p>Review or refresh your {name} details in <a href="/workspace/settings">Business details</a>.</p>
      ) : null}
      {state === 'connected' && canManage && !early && reconnect?.state === 'soon' ? (
        <p><button type="button" disabled={busy} onClick={() => setEarly(true)}>Reconnect {name} now</button></p>
      ) : null}
      {state === 'connected' ? <p className="muted">Posts are still shared by hand. <a href="/workspace/campaigns">Write a draft</a></p> : null}

      {canManage && current.hasRecord && state !== 'confirm' ? (
        leaving ? (
          <div>
            <p>Disconnect {name}? Our access key and the copy of your {name} details saved here are deleted. Details added to Business details stay.</p>
            <button type="button" disabled={busy} onClick={disconnect}>{busy ? 'Disconnecting…' : 'Disconnect'}</button>{' '}
            <button type="button" className="secondary" disabled={busy} onClick={() => setLeaving(false)}>Keep connected</button>
          </div>
        ) : <p><button type="button" className="secondary" disabled={busy} onClick={() => setLeaving(true)}>Disconnect {name}</button></p>
      ) : null}
    </section>
  )
}
