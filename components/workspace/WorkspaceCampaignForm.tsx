'use client'

import { FormEvent, useState } from 'react'
import type { Campaign } from '@/lib/workspace/types'

export function WorkspaceCampaignForm({ campaigns }: { campaigns: Campaign[] }) {
  const [items, setItems] = useState(campaigns)
  const [title, setTitle] = useState('')
  const [detail, setDetail] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    const response = await fetch('/api/workspace/campaigns', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, detail }),
    })
    const payload = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(payload.error || 'Could not save the campaign draft.')
      return
    }
    setItems((current) => [payload.campaign, ...current])
    setTitle('')
    setDetail('')
  }

  return (
    <div>
      <form onSubmit={onSubmit}>
        <label>Campaign title<input value={title} onChange={(event) => setTitle(event.target.value)} required /></label>
        <label>Details<textarea value={detail} onChange={(event) => setDetail(event.target.value)} rows={4} /></label>
        {error ? <p className="error">{error}</p> : null}
        <button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save draft'}</button>
      </form>
      <ul>
        {items.map((campaign) => (
          <li key={campaign.id}><strong>{campaign.title}</strong> · {campaign.status}<br /><span className="muted">{campaign.detail}</span></li>
        ))}
      </ul>
    </div>
  )
}
