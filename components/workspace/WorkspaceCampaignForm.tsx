'use client'

import { FormEvent, useState } from 'react'
import type { Campaign, CatalogItem, MarketingChannelDraft } from '@/lib/workspace/types'

function channelLabel(channel: MarketingChannelDraft['channel']): string {
  switch (channel) {
    case 'facebook':
      return 'Facebook'
    case 'instagram':
      return 'Instagram'
    case 'email':
      return 'Email'
    default: {
      const exhaustive: never = channel
      return exhaustive
    }
  }
}

export function WorkspaceCampaignForm({
  campaigns,
  catalog,
  canApprove,
}: {
  campaigns: Campaign[]
  catalog: CatalogItem[]
  canApprove: boolean
}) {
  const [items, setItems] = useState(campaigns)
  const [title, setTitle] = useState('')
  const [detail, setDetail] = useState('')
  const [catalogItemId, setCatalogItemId] = useState(catalog[0]?.id ?? '')
  const [ownerNote, setOwnerNote] = useState('')
  const [channels, setChannels] = useState<MarketingChannelDraft[]>([])
  const [photoNote, setPhotoNote] = useState('')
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

  async function onGenerate(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    const response = await fetch('/api/workspace/campaigns/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ catalogItemId, ownerNote }),
    })
    const payload = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(payload.error || 'Could not generate the campaign draft.')
      return
    }
    setItems((current) => [payload.campaign, ...current])
    setChannels(payload.channels ?? [])
    setPhotoNote(payload.photoNote ?? '')
    setOwnerNote('')
  }

  async function onApprove(id: string) {
    setPending(true)
    setError('')
    const response = await fetch(`/api/workspace/campaigns/${id}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    })
    const payload = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(payload.error || 'Could not approve the campaign draft.')
      return
    }
    setItems((current) => current.map((campaign) => campaign.id === id ? payload.campaign : campaign))
  }

  return (
    <div>
      <form onSubmit={onGenerate}>
        <label>Catalog item
          <select value={catalogItemId} onChange={(event) => setCatalogItemId(event.target.value)} required>
            {catalog.length === 0 ? <option value="">Add a catalog item first</option> : null}
            {catalog.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label>Owner note<textarea value={ownerNote} onChange={(event) => setOwnerNote(event.target.value)} rows={2} placeholder="Optional fact the bakery wants in the draft" /></label>
        <button type="submit" disabled={pending || !catalogItemId}>{pending ? 'Generating…' : 'Generate Facebook, Instagram, and email drafts'}</button>
      </form>
      {photoNote ? <p className="muted">{photoNote}</p> : null}
      {channels.map((channel) => (
        <p key={channel.channel}>
          <strong>{channelLabel(channel.channel)}</strong>
          {channel.subject ? <> · {channel.subject}</> : null}
          <br />
          <span className="muted">{channel.body}</span>
        </p>
      ))}
      <form onSubmit={onSubmit}>
        <label>Campaign title<input value={title} onChange={(event) => setTitle(event.target.value)} required /></label>
        <label>Details<textarea value={detail} onChange={(event) => setDetail(event.target.value)} rows={4} /></label>
        {error ? <p className="error">{error}</p> : null}
        <button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save draft'}</button>
      </form>
      <ul>
        {items.map((campaign) => (
          <li key={campaign.id}>
            <strong>{campaign.title}</strong> · {campaign.status}
            <br />
            <span className="muted">{campaign.detail}</span>
            {canApprove && campaign.status === 'draft' ? (
              <>
                <br />
                <button type="button" className="secondary" disabled={pending} onClick={() => void onApprove(campaign.id)}>Approve draft</button>
              </>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  )
}
