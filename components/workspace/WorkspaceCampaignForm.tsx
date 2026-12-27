'use client'

import { useRouter } from 'next/navigation'
import { FormEvent, useEffect, useState } from 'react'
import { useWorkspaceBackend } from '@/components/workspace/backend'
import { FormHeading } from '@/components/workspace/FormHeading'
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
  productsHref,
}: {
  campaigns: Campaign[]
  catalog: CatalogItem[]
  canApprove: boolean
  productsHref: string
}) {
  const router = useRouter()
  const { request, refresh = router.refresh } = useWorkspaceBackend()
  const [items, setItems] = useState(campaigns)
  const [open, setOpen] = useState(false)
  const [own, setOwn] = useState(false)
  const [status, setStatus] = useState('')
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

  // Older links go straight to the form for writing your own.
  useEffect(() => {
    if (window.location.hash !== '#manual-draft') return
    setOwn(true)
    setOpen(true)
  }, [])

  function startDraft() {
    setOwn(catalog.length === 0)
    setError('')
    setStatus('')
    setChannels([])
    setPhotoNote('')
    setOpen(true)
  }

  function saved() {
    setOpen(false)
    setStatus('Draft saved. Nothing is posted or sent.')
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    const response = await request('/api/workspace/campaigns', {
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
    refresh()
    setItems((current) => [payload.campaign, ...current])
    setTitle('')
    setDetail('')
    saved()
  }

  async function onGenerate(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    const response = await request('/api/workspace/campaigns/generate', {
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
    refresh()
    setItems((current) => [payload.campaign, ...current])
    setChannels(payload.channels ?? [])
    setPhotoNote(payload.photoNote ?? '')
    setOwnerNote('')
    saved()
  }

  async function onApprove(id: string) {
    setPending(true)
    setError('')
    const response = await request(`/api/workspace/campaigns/${id}/approve`, {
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
    refresh()
    setItems((current) => current.map((campaign) => campaign.id === id ? payload.campaign : campaign))
  }

  const waiting = items.filter(({ status }) => status === 'draft').length
  const problem = error ? <p role="alert" className="error">{error}</p> : null
  if (open) {
    return own ? (
      <form id="manual-draft" onSubmit={onSubmit}>
        <FormHeading>Write your own draft</FormHeading>
        <label>Title<input value={title} onChange={(event) => setTitle(event.target.value)} required /></label>
        <label>Your post or email<textarea value={detail} onChange={(event) => setDetail(event.target.value)} rows={6} /></label>
        {problem}
        <div className="buttons">
          <button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save draft'}</button>
          {catalog.length > 0 ? <button type="button" className="secondary" disabled={pending} onClick={() => setOwn(false)}>Start from a product instead</button> : null}
          <button type="button" className="secondary" disabled={pending} onClick={() => setOpen(false)}>Cancel</button>
        </div>
        {catalog.length === 0 ? <p>Tip: once you’ve <a href={productsHref}>added a product</a>, we can fill in a draft for you.</p> : null}
      </form>
    ) : (
      <form onSubmit={onGenerate}>
        <FormHeading>New draft from a product</FormHeading>
        <p>We fill in a Facebook post, an Instagram post and an email from the product’s details. You check them before using them.</p>
        <label>Product
          <select value={catalogItemId} onChange={(event) => setCatalogItemId(event.target.value)} required>
            {catalog.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        {product?.photoId && <img src={`/api/workspace/photos/${product.photoId}`} alt={product.name} className="thumb" />}
        {product && <p>{product.name} · ${(product.priceCents / 100).toFixed(2)} · {product.leadTimeHours} hours of notice</p>}
        <label>What makes this special today?<textarea value={ownerNote} onChange={(event) => setOwnerNote(event.target.value)} rows={2} placeholder="For example, we picked the berries this morning." /></label>
        {problem}
        <div className="buttons">
          <button type="submit" disabled={pending || !catalogItemId}>{pending ? 'Writing…' : 'Create draft'}</button>
          <button type="button" className="secondary" disabled={pending} onClick={() => setOwn(true)}>Write my own instead</button>
          <button type="button" className="secondary" disabled={pending} onClick={() => setOpen(false)}>Cancel</button>
        </div>
      </form>
    )
  }

  return (
    <div>
      <div className="toolbar">
        <p role="status" className={status ? 'ok' : 'muted'}>{status || (waiting ? `${waiting} ${waiting === 1 ? 'draft' : 'drafts'} not approved yet` : campaigns.length ? 'No drafts waiting' : '')}</p>
        <button type="button" onClick={startDraft}>New draft</button>
      </div>
      {problem}
      {photoNote ? <p className="muted">{photoNote}</p> : null}
      {channels.map((channel) => (
        <p key={channel.channel}>
          <strong>{channelLabel(channel.channel)}</strong>
          {channel.subject ? <> · {channel.subject}</> : null}
          <br />
          <span className="muted draft-copy">{channel.body}</span>
        </p>
      ))}
      {items.length === 0 ? (
        <div className="empty-state">
          <h2>No campaigns yet</h2>
          <p>Pick a product and we’ll fill in a post and an email for you to edit.</p>
        </div>
      ) : null}
      <ul id="saved-drafts" className="draft-list">
        {items.map((campaign) => (
          <li key={campaign.id}>
            <details>
              <summary>{campaign.title} · {campaign.status}</summary>
              <p className="draft-copy">{campaign.detail}</p>
              {canApprove && campaign.status === 'draft' ? (
                <button type="button" className="secondary" disabled={pending} onClick={() => void onApprove(campaign.id)}>Approve draft</button>
              ) : null}
            </details>
          </li>
        ))}
      </ul>
    </div>
  )
}
