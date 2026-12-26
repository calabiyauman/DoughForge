'use client'

import { useRouter } from 'next/navigation'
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
  const router = useRouter()
  const [items, setItems] = useState(campaigns)
  const [title, setTitle] = useState('')
  const [detail, setDetail] = useState('')
  const [chosen, setCatalogItemId] = useState('')
  const product = catalog.find(item => item.id === chosen) ?? catalog[0]
  const catalogItemId = product?.id ?? ''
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
    router.refresh()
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
    router.refresh()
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
    router.refresh()
    setItems((current) => current.map((campaign) => campaign.id === id ? payload.campaign : campaign))
  }

  return (
    <div>
      {catalog.length === 0 ? <p><a href="#catalog">View the catalog</a> or write a draft below.</p> : <form onSubmit={onGenerate}>
        <label>Catalog item
          <select value={catalogItemId} onChange={(event) => { setCatalogItemId(event.target.value); setChannels([]); setPhotoNote('') }} required>
            {catalog.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        {product?.photoId && <img src={`/api/workspace/photos/${product.photoId}`} alt={product.name} className="thumb" />}
        {product && <p>{product.name} · ${(product.priceCents / 100).toFixed(2)} · {product.leadTimeHours} hours of notice</p>}
        <label>What makes this special today?<textarea value={ownerNote} onChange={(event) => setOwnerNote(event.target.value)} rows={2} placeholder="For example, we picked the berries this morning." /></label>
        <button type="submit" disabled={pending || !catalogItemId}>{pending ? 'Generating…' : 'Generate Facebook, Instagram, and email drafts'}</button>
      </form>}
      {photoNote ? <p className="muted">{photoNote}</p> : null}
      {channels.map((channel) => (
        <p key={channel.channel}>
          <strong>{channelLabel(channel.channel)}</strong>
          {channel.subject ? <> · {channel.subject}</> : null}
          <br />
          <span className="muted draft-copy">{channel.body}</span>
        </p>
      ))}
      <form id="manual-draft" onSubmit={onSubmit}>
        <h3>Write your own draft</h3>
        <label>Campaign title<input value={title} onChange={(event) => setTitle(event.target.value)} required /></label>
        <label>Details<textarea value={detail} onChange={(event) => setDetail(event.target.value)} rows={4} /></label>
        {error ? <p role="alert" className="error">{error}</p> : null}
        <button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save draft'}</button>
      </form>
      <h3 id="saved-drafts">Saved campaigns</h3>
      {items.length === 0 && <p>Your first saved campaign will appear here.</p>}
      <ul className="draft-list">
        {items.map((campaign) => (
          <li key={campaign.id}>
            <details>
              <summary>{campaign.title} · {campaign.status}</summary>
              <p className="draft-copy">{campaign.detail}</p>
            {canApprove && campaign.status === 'draft' ? (
              <>
                <br />
                <button type="button" className="secondary" disabled={pending} onClick={() => void onApprove(campaign.id)}>Approve draft</button>
              </>
            ) : null}
            </details>
          </li>
        ))}
      </ul>
    </div>
  )
}
