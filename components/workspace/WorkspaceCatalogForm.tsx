'use client'

import { FormEvent, useState } from 'react'
import type { CatalogItem, ItemFulfillment } from '@/lib/workspace/types'

function emptyDraft() {
  return {
    name: '',
    price: '',
    cost: '',
    photoUrl: '',
    photoId: '',
    dailyCapacity: '12',
    leadTimeHours: '24',
    description: '',
    category: 'Bakery',
    occasion: '',
    priceNote: '',
    noticeLabel: '',
    fulfillment: 'both' as ItemFulfillment,
    listedOnShop: true,
    ctaLabel: 'Add to request',
  }
}

export function WorkspaceCatalogForm({ items, canWrite }: { items: CatalogItem[]; canWrite: boolean }) {
  const [catalog, setCatalog] = useState(items)
  const [editingId, setEditingId] = useState('')
  const [draft, setDraft] = useState(emptyDraft)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  function startEdit(item: CatalogItem) {
    setEditingId(item.id)
    setDraft({
      name: item.name,
      price: (item.priceCents / 100).toFixed(2),
      cost: item.costCents == null ? '' : (item.costCents / 100).toFixed(2),
      photoUrl: item.photoUrl,
      photoId: item.photoId,
      dailyCapacity: String(item.dailyCapacity),
      leadTimeHours: String(item.leadTimeHours),
      description: item.description,
      category: item.category,
      occasion: item.occasion,
      priceNote: item.priceNote,
      noticeLabel: item.noticeLabel,
      fulfillment: item.fulfillment,
      listedOnShop: item.listedOnShop,
      ctaLabel: item.ctaLabel,
    })
  }

  async function uploadPhoto(file: File | undefined) {
    if (!file) return
    setPending(true)
    setError('')
    const form = new FormData()
    form.set('file', file)
    const response = await fetch('/api/workspace/photos', { method: 'POST', body: form })
    const payload = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(payload.error || 'Could not upload the photo.')
      return
    }
    setDraft((current) => ({ ...current, photoId: payload.photo.id }))
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    const body = {
      name: draft.name,
      priceCents: Math.round(Number(draft.price) * 100),
      costCents: draft.cost.trim() === '' ? null : Math.round(Number(draft.cost) * 100),
      photoUrl: draft.photoUrl,
      photoId: draft.photoId,
      dailyCapacity: Number(draft.dailyCapacity),
      leadTimeHours: Number(draft.leadTimeHours),
      description: draft.description,
      category: draft.category,
      occasion: draft.occasion,
      priceNote: draft.priceNote,
      noticeLabel: draft.noticeLabel,
      fulfillment: draft.fulfillment,
      listedOnShop: draft.listedOnShop,
      ctaLabel: draft.ctaLabel,
    }
    const response = await fetch(editingId ? `/api/workspace/catalog/${editingId}` : '/api/workspace/catalog', {
      method: editingId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const payload = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(payload.error || 'Could not save the catalog item.')
      return
    }
    setCatalog((current) => {
      const next = editingId
        ? current.map((item) => item.id === editingId ? payload.item : item)
        : [...current, payload.item]
      return next.sort((a, b) => a.name.localeCompare(b.name))
    })
    setEditingId('')
    setDraft(emptyDraft())
  }

  return (
    <div>
      {canWrite ? (
        <form onSubmit={onSubmit}>
          <label>Item name<input value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} required /></label>
          <div className="row">
            <label>Price<input value={draft.price} onChange={(event) => setDraft((current) => ({ ...current, price: event.target.value }))} required /></label>
            <label>Cost<input value={draft.cost} onChange={(event) => setDraft((current) => ({ ...current, cost: event.target.value }))} placeholder="Optional" /></label>
          </div>
          <div className="row">
            <label>Photo URL<input value={draft.photoUrl} onChange={(event) => setDraft((current) => ({ ...current, photoUrl: event.target.value }))} placeholder="https://" /></label>
          </div>
          <label>Upload photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => void uploadPhoto(event.target.files?.[0])} /></label>
          {draft.photoId ? <img className="thumb" src={`/api/workspace/photos/${draft.photoId}`} alt="Catalog photo preview" /> : null}
          <label>Shop description<textarea value={draft.description} onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))} rows={3} /></label>
          <div className="row">
            <label>Category<input value={draft.category} onChange={(event) => setDraft((current) => ({ ...current, category: event.target.value }))} /></label>
            <label>Occasion<input value={draft.occasion} onChange={(event) => setDraft((current) => ({ ...current, occasion: event.target.value }))} /></label>
          </div>
          <div className="row">
            <label>Price note<input value={draft.priceNote} onChange={(event) => setDraft((current) => ({ ...current, priceNote: event.target.value }))} /></label>
            <label>Notice label<input value={draft.noticeLabel} onChange={(event) => setDraft((current) => ({ ...current, noticeLabel: event.target.value }))} /></label>
          </div>
          <div className="row">
            <label>Fulfillment
              <select value={draft.fulfillment} onChange={(event) => setDraft((current) => ({ ...current, fulfillment: event.target.value as ItemFulfillment }))}>
                <option value="both">Pickup and local delivery</option>
                <option value="pickup">Pickup</option>
                <option value="local_delivery">Local delivery</option>
              </select>
            </label>
            <label>Shop button<input value={draft.ctaLabel} onChange={(event) => setDraft((current) => ({ ...current, ctaLabel: event.target.value }))} /></label>
          </div>
          <label>
            <input type="checkbox" checked={draft.listedOnShop} onChange={(event) => setDraft((current) => ({ ...current, listedOnShop: event.target.checked }))} />
            Show this item on the public shop
          </label>
          <div className="row">
            <label>Daily capacity<input value={draft.dailyCapacity} onChange={(event) => setDraft((current) => ({ ...current, dailyCapacity: event.target.value }))} /></label>
            <label>Lead time hours<input value={draft.leadTimeHours} onChange={(event) => setDraft((current) => ({ ...current, leadTimeHours: event.target.value }))} /></label>
          </div>
          {error ? <p className="error">{error}</p> : null}
          <button type="submit" disabled={pending}>{pending ? 'Saving…' : editingId ? 'Save catalog item' : 'Add catalog item'}</button>
        </form>
      ) : (
        <p className="muted">Your role can view the catalog. Owners and managers add or edit items.</p>
      )}
      <ul>
        {catalog.map((item) => (
          <li key={item.id}>
            {item.photoId ? <img className="thumb" src={`/api/workspace/photos/${item.photoId}`} alt="" /> : null}
            <strong>{item.name}</strong> · ${(item.priceCents / 100).toFixed(2)}{item.costCents == null ? '' : ` · cost $${(item.costCents / 100).toFixed(2)}`} · {item.listedOnShop ? 'on shop' : 'hidden'} · capacity {item.dailyCapacity} · {item.leadTimeHours}h lead
            {canWrite ? <> · <button type="button" className="secondary" onClick={() => startEdit(item)}>Edit</button></> : null}
          </li>
        ))}
      </ul>
    </div>
  )
}
