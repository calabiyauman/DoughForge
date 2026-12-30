'use client'

import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

export function PickupWindowEditor({ slug, token, current, options }: { slug: string; token: string; current: string; options: string[] }) {
  const router = useRouter()
  const [window, setWindow] = useState(options.includes(current) ? current : '')
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setMessage('')
    try {
      const response = await fetch('/api/storefront/' + encodeURIComponent(slug) + '/order/' + encodeURIComponent(token) + '/pickup-window', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pickupWindow: window }),
      })
      const body = await response.json()
      if (!response.ok) setMessage(body.error || 'The window could not be changed. Contact the bakery.')
      else { setMessage('Pickup window saved. The bakery can see the change.'); router.refresh() }
    } catch { setMessage('We could not confirm the change. Refresh this page or contact the bakery.') }
    finally { setPending(false) }
  }
  return <form onSubmit={submit} className="pickup-editor">
    <label htmlFor="new-pickup-window">Change pickup window
      <select id="new-pickup-window" required value={window} onChange={event => setWindow(event.target.value)}>
        <option value="">Choose a window</option>{options.map(option => <option key={option} value={option}>{option}</option>)}
      </select>
    </label>
    <button type="submit" disabled={pending || !window}>{pending ? 'Saving…' : 'Save pickup window'}</button>
    {message ? <p role="status">{message}</p> : null}
  </form>
}
