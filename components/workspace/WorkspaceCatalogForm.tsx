'use client'

import { useRouter } from 'next/navigation'
import { FormEvent, useEffect, useState } from 'react'
import { useWorkspaceBackend } from '@/components/workspace/backend'
import { FormHeading } from '@/components/workspace/FormHeading'
import { PHOTO_TYPES, usePhotoUpload } from '@/components/workspace/marketing/usePhotoUpload'
import { LEFT_AFTER_COST, PRODUCT_COST_NOTE } from '@/lib/workspace/productCost'
import { formatCents } from '@/lib/workspace/sales'
import { WEEKDAYS, type CatalogItem, type CatalogPricing, type ItemFulfillment, type Location, type Weekday } from '@/lib/workspace/types'
import { typedCents, typedNumber } from '@/lib/workspace/typedNumber'

function locationCapacityDraft(locations: Location[], item?: CatalogItem, fallback = '12') {
  const capacities: Record<string, string> = {}
  for (const location of locations) {
    const value = item?.locationCapacities?.[location.id]
    capacities[location.id] = String(value ?? item?.dailyCapacity ?? Number(fallback))
  }
  return capacities
}

function emptyDraft(locations: Location[]) {
  return {
    name: '',
    price: '',
    cost: '',
    photoUrl: '',
    photoId: '',
    dailyCapacity: '12',
    locationCapacities: locationCapacityDraft(locations),
    leadTimeHours: '24',
    description: '',
    category: 'Bakery',
    occasion: '',
    priceNote: '',
    noticeLabel: '',
    fulfillment: 'both' as ItemFulfillment,
    listedOnShop: false,
    seasonal: false,
    ctaLabel: 'Add to request',
    pricingType: 'fixed' as CatalogPricing,
    availableWeekdays: [] as Weekday[],
    availableFrom: '',
    availableUntil: '',
    orderBy: '',
  }
}

export function WorkspaceCatalogForm({
  items,
  locations,
  canWrite,
  campaignsHref,
}: {
  items: CatalogItem[]
  locations: Location[]
  canWrite: boolean
  campaignsHref: string
}) {
  const router = useRouter()
  const { request, refresh = router.refresh, photoSrc } = useWorkspaceBackend()
  const upload = usePhotoUpload()
  const [saved, setSaved] = useState('')
  const [catalog, setCatalog] = useState(items)
  const [open, setOpen] = useState(false)
  const [editingId, setEditingId] = useState('')
  const [openedAt, setOpenedAt] = useState('')
  const [draft, setDraft] = useState(() => emptyDraft(locations))
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  function startNew() {
    setSaved('')
    setError('')
    setEditingId('')
    setDraft(emptyDraft(locations))
    setOpen(true)
  }

  // The getting started steps link straight to an empty form.
  useEffect(() => {
    if (!canWrite) return
    const { hash, search, pathname } = window.location
    if (hash === '#add') setOpen(true)
    const query = new URLSearchParams(search)
    const idea = query.get('add')?.trim().slice(0, 80)
    if (!idea) return
    query.delete('add')
    const rest = query.toString()
    window.history.replaceState(null, '', pathname + (rest && `?${rest}`) + hash)
    setDraft((current) => ({ ...current, name: idea }))
    setOpen(true)
  }, [canWrite])

  function startEdit(item: CatalogItem) {
    setSaved('')
    setError('')
    setOpen(true)
    setEditingId(item.id)
    setOpenedAt(item.updatedAt)
    setDraft({
      name: item.name,
      price: (item.priceCents / 100).toFixed(2),
      cost: item.costCents == null ? '' : (item.costCents / 100).toFixed(2),
      photoUrl: item.photoUrl,
      photoId: item.photoId,
      dailyCapacity: String(item.dailyCapacity),
      locationCapacities: locationCapacityDraft(locations, item),
      leadTimeHours: String(item.leadTimeHours),
      description: item.description,
      category: item.category,
      occasion: item.occasion,
      priceNote: item.priceNote,
      noticeLabel: item.noticeLabel,
      fulfillment: item.fulfillment,
      listedOnShop: item.listedOnShop,
      seasonal: item.seasonal,
      ctaLabel: item.ctaLabel,
      pricingType: item.pricingType ?? 'starting_at',
      availableWeekdays: item.availableWeekdays ?? [],
      availableFrom: item.availableFrom ?? '',
      availableUntil: item.availableUntil ?? '',
      orderBy: item.orderBy ?? '',
    })
  }

  async function uploadPhoto(file: File | undefined) {
    if (!file) return
    setPending(true)
    setError('')
    try {
      const photo = await upload(file)
      setDraft((current) => ({ ...current, photoId: photo.id }))
    } catch (problem) {
      setError((problem as Error).message)
    } finally {
      setPending(false)
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    const locationCapacities = Object.fromEntries(
      locations.map((location) => [location.id, typedNumber(draft.locationCapacities[location.id] ?? draft.dailyCapacity)])
    )
    const body = {
      name: draft.name,
      priceCents: typedCents(draft.price),
      costCents: draft.cost.trim() === '' ? null : typedCents(draft.cost),
      photoUrl: draft.photoUrl,
      photoId: draft.photoId,
      dailyCapacity: typedNumber(draft.dailyCapacity),
      locationCapacities,
      leadTimeHours: typedNumber(draft.leadTimeHours),
      description: draft.description,
      category: draft.category,
      occasion: draft.occasion,
      priceNote: draft.priceNote,
      noticeLabel: draft.noticeLabel,
      fulfillment: draft.fulfillment,
      listedOnShop: draft.listedOnShop,
      seasonal: draft.seasonal,
      ctaLabel: draft.ctaLabel,
      pricingType: draft.pricingType,
      availableWeekdays: draft.availableWeekdays,
      availableFrom: draft.availableFrom,
      availableUntil: draft.availableUntil,
      orderBy: draft.orderBy,
      ...(editingId && { expectedUpdatedAt: openedAt }),
    }
    const response = await request(editingId ? `/api/workspace/catalog/${editingId}` : '/api/workspace/catalog', {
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
    setSaved(payload.item.name)
    refresh()
    setOpen(false)
    setEditingId('')
    setDraft(emptyDraft(locations))
  }

  function capacitySummary(item: CatalogItem) {
    // A saved limit of 0 means there isn't one.
    const limit = (count: number) => count ? `up to ${count} a day` : 'no daily limit'
    if (locations.length <= 1) return limit(item.locationCapacities?.[locations[0]?.id] ?? item.dailyCapacity)
    return locations
      .map((location) => `${location.name}: ${limit(item.locationCapacities?.[location.id] ?? item.dailyCapacity)}`)
      .join(' · ')
  }

  const [only] = locations.length === 1 ? locations : []
  if (open) {
    return (
      <form onSubmit={onSubmit}>
          <FormHeading>{editingId ? `Edit ${draft.name}` : 'Add a product'}</FormHeading>
          <label>Name<input value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} required /></label>
          <div className="row">
            <label>Price in dollars<input value={draft.price} inputMode="decimal" placeholder="9.50" onChange={(event) => setDraft((current) => ({ ...current, price: event.target.value }))} required /></label>
            <label>What it costs you to make<input value={draft.cost} inputMode="decimal" onChange={(event) => setDraft((current) => ({ ...current, cost: event.target.value }))} placeholder="Optional" /></label>
          </div>
          <label>How is this priced?
            <select value={draft.pricingType} onChange={(event) => setDraft(current => ({ ...current, pricingType: event.target.value as CatalogPricing }))}>
              <option value="fixed">Fixed product price</option>
              <option value="starting_at">Starting price for a custom request</option>
            </select>
          </label>
          <p className="muted">Customers send a request. You confirm the order and any tax or delivery charges.</p>
          {locations.length > 1 ? locations.map((location) => (
            <label key={location.id}>
              How many can {location.name} make a day? (0 means no limit)
              <input
                value={draft.locationCapacities[location.id] ?? draft.dailyCapacity} inputMode="numeric"
                onChange={(event) => setDraft((current) => ({
                  ...current,
                  locationCapacities: { ...current.locationCapacities, [location.id]: event.target.value },
                }))}
              />
            </label>
          )) : (
            <label>How many can you make a day? (0 means no limit)
              <input
                value={(only && draft.locationCapacities[only.id]) ?? draft.dailyCapacity} inputMode="numeric"
                onChange={(event) => setDraft((current) => ({
                  ...current,
                  dailyCapacity: event.target.value,
                  locationCapacities: only ? { [only.id]: event.target.value } : {},
                }))}
              />
            </label>
          )}
          <label className="file">Photo<input type="file" accept={PHOTO_TYPES} onChange={(event) => void uploadPhoto(event.target.files?.[0])} /></label>
          {draft.photoId ? <img className="thumb" src={photoSrc(draft.photoId)} alt="Product photo preview" /> : null}
          <label>Description for customers<textarea value={draft.description} onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))} rows={3} /></label>
          <label className="agree">
            <input type="checkbox" checked={draft.listedOnShop} onChange={(event) => setDraft((current) => ({ ...current, listedOnShop: event.target.checked }))} />
            Show this on my public shop
          </label>
          <details>
          <summary>More options</summary>
          <fieldset>
            <legend>Days this product is available</legend>
            <p className="muted">Leave all days unchecked if it can be requested any day.</p>
            {WEEKDAYS.map(day => <label className="agree" key={day}>
              <input type="checkbox" checked={draft.availableWeekdays.includes(day)} onChange={event => setDraft(current => ({
                ...current,
                availableWeekdays: event.target.checked ? [...current.availableWeekdays, day] : current.availableWeekdays.filter(value => value !== day),
              }))} />{day[0].toUpperCase() + day.slice(1)}
            </label>)}
          </fieldset>
          <div className="row">
            <label>First pickup or delivery date<input type="date" value={draft.availableFrom} onChange={event => setDraft(current => ({ ...current, availableFrom: event.target.value }))} /></label>
            <label>Last pickup or delivery date<input type="date" value={draft.availableUntil} onChange={event => setDraft(current => ({ ...current, availableUntil: event.target.value }))} /></label>
          </div>
          <label>Last day customers can order<input type="date" value={draft.orderBy} onChange={event => setDraft(current => ({ ...current, orderBy: event.target.value }))} /></label>
          <p className="muted">Use these optional dates for holiday drops. The product stops appearing after the last day to order.</p>
          <div className="row">
            <label>Category<input value={draft.category} onChange={(event) => setDraft((current) => ({ ...current, category: event.target.value }))} /></label>
            <label>Occasion<input value={draft.occasion} onChange={(event) => setDraft((current) => ({ ...current, occasion: event.target.value }))} /></label>
          </div>
          <div className="row">
            <label>Price note<input value={draft.priceNote} onChange={(event) => setDraft((current) => ({ ...current, priceNote: event.target.value }))} /></label>
            <label>Order-ahead note<input value={draft.noticeLabel} placeholder="Order a day ahead" onChange={(event) => setDraft((current) => ({ ...current, noticeLabel: event.target.value }))} /></label>
          </div>
          <div className="row">
            <label>Pickup or delivery
              <select value={draft.fulfillment} onChange={(event) => setDraft((current) => ({ ...current, fulfillment: event.target.value as ItemFulfillment }))}>
                <option value="both">Pickup and local delivery</option>
                <option value="pickup">Pickup</option>
                <option value="local_delivery">Local delivery</option>
              </select>
            </label>
            <label>Button on your shop<input value={draft.ctaLabel} onChange={(event) => setDraft((current) => ({ ...current, ctaLabel: event.target.value }))} /></label>
          </div>
          <div className="row">
            <label>Hours of notice you need<input value={draft.leadTimeHours} inputMode="numeric" onChange={(event) => setDraft((current) => ({ ...current, leadTimeHours: event.target.value }))} /></label>
            {locations.length > 1 ? (
              <label>Daily limit for any new location<input value={draft.dailyCapacity} inputMode="numeric" onChange={(event) => setDraft((current) => ({ ...current, dailyCapacity: event.target.value }))} /></label>
            ) : null}
          </div>
          <label>Photo web address, if it’s already online<input value={draft.photoUrl} onChange={(event) => setDraft((current) => ({ ...current, photoUrl: event.target.value }))} placeholder="https://" /></label>
          <label className="agree">
            <input type="checkbox" checked={draft.seasonal} onChange={(event) => setDraft((current) => ({ ...current, seasonal: event.target.checked }))} />
            Seasonal. Show it only between the seasonal dates in Shop settings
          </label>
          </details>
          {error ? <p role="alert" className="error">{error}</p> : null}
          <div className="buttons">
            <button type="submit" disabled={pending}>{pending ? 'Saving…' : editingId ? 'Save changes' : 'Add product'}</button>
            <button type="button" className="secondary" disabled={pending} onClick={() => setOpen(false)}>Cancel</button>
          </div>
      </form>
    )
  }

  return (
    <div>
      <div className="toolbar">
        <p role="status" className={saved ? 'ok' : 'muted'}>
          {saved ? <>{saved} saved. <a href={campaignsHref}>Tell people about it</a></> : catalog.length ? `${catalog.length} ${catalog.length === 1 ? 'product' : 'products'}` : ''}
        </p>
        {canWrite ? <button type="button" onClick={startNew}>Add a product</button> : null}
      </div>
      {canWrite ? null : <p className="muted">Owners and managers add and edit products.</p>}
      {catalog.length === 0 ? (
        <div className="empty-state">
          <h2>No products yet</h2>
          <p>{canWrite ? 'Add your first one. A name and a price are enough to start, and you can fill in the rest later.' : 'They’ll show up here once an owner or manager adds them.'}</p>
        </div>
      ) : null}
      {catalog.some(({ costCents }) => costCents != null) ? <p className="muted">{PRODUCT_COST_NOTE}</p> : null}
      <ul className="rows">
        {catalog.map((item) => (
          <li key={item.id} className="entry">
            {item.photoId ? <img className="thumb" src={photoSrc(item.photoId)} alt="" /> : null}
            <div>
              <strong>{item.name}</strong> · ${(item.priceCents / 100).toFixed(2)}
              <small>
                {item.listedOnShop ? 'On your shop' : 'Not on your shop'}{item.seasonal ? ' · seasonal' : ''} · {capacitySummary(item)} · {item.leadTimeHours} hours’ notice{item.costCents == null ? '' : ` · costs ${formatCents(item.costCents)} to make, ${formatCents(item.priceCents - item.costCents)} ${LEFT_AFTER_COST}`}
              </small>
            </div>
            {canWrite ? <div className="buttons"><button type="button" className="secondary" aria-label={`Edit ${item.name}`} onClick={() => startEdit(item)}>Edit</button></div> : null}
          </li>
        ))}
      </ul>
    </div>
  )
}
