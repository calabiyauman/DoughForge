'use client'

import { useState } from 'react'
import { useLinkToken } from '@/components/demo-booking/useLinkToken'

// Opening the link changes nothing. Email scanners open links too, so it takes a button.
export function UnsubscribeForm({ contactEmail }: { contactEmail: string }) {
  const token = useLinkToken()
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit() {
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/unsubscribe', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', body: JSON.stringify({ token }),
      })
      const body = await response.json()
      if (response.ok && body.unsubscribed === true) setDone(true)
      else setError(body.error || 'We couldn’t confirm that you’re unsubscribed. Please try again.')
    } catch {
      setError('We couldn’t confirm that you’re unsubscribed. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  const contact = <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
  if (token === null) {
    return (
      <div className="card">
        <p>Use the unsubscribe link in one of our marketing emails, or email {contact} and we’ll stop them for you.</p>
      </div>
    )
  }
  if (done) {
    return (
      <div className="card" role="status">
        <h2>You’re unsubscribed</h2>
        <p>We won’t send marketing to this email address. We may still email you about early access or a demo you asked for.</p>
        <p>To be removed completely, email {contact}.</p>
      </div>
    )
  }
  return (
    <div className="card">
      <p>Stop marketing emails from DoughForge?</p>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <button type="button" disabled={busy || !token} onClick={() => void submit()}>{busy ? 'Saving…' : 'Unsubscribe'}</button>
      <p>Questions? Email {contact}.</p>
    </div>
  )
}
