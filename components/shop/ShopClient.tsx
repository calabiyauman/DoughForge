'use client'

import { FormEvent, useMemo, useState } from 'react'
import { AppChrome } from '@/components/brand/AppChrome'
import { shopStyles } from '@/components/shop/shop.css'
import type { FulfillmentType, PublicCatalogItem, PublicStorefront } from '@/lib/workspace/types'

interface CartLine {
  item: PublicCatalogItem
  quantity: number
}

function money(cents: number) {
  return `$${(cents / 100).toFixed(2)}`
}

function photoSrc(item: PublicCatalogItem, slug?: string) {
  if (item.photoId && slug) return `/api/storefront/${slug}/photos/${item.photoId}`
  return item.photoUrl
}

export function ShopClient({
  storefront,
  slug,
  demo = false,
}: {
  storefront: PublicStorefront
  slug?: string
  demo?: boolean
}) {
  const [category, setCategory] = useState('all')
  const [occasion, setOccasion] = useState('all')
  const [fulfillmentFilter, setFulfillmentFilter] = useState('all')
  const [cart, setCart] = useState<CartLine[]>([])
  const [customerName, setCustomerName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [fulfillment, setFulfillment] = useState<FulfillmentType | ''>('')
  const [preferredDate, setPreferredDate] = useState(storefront.bakery.storefront.earliestRequestDate)
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [pending, setPending] = useState(false)

  const categories = useMemo(() => ['all', ...new Set(storefront.catalog.map((item) => item.category).filter(Boolean))], [storefront.catalog])
  const occasions = useMemo(() => ['all', ...new Set(storefront.catalog.map((item) => item.occasion).filter(Boolean))], [storefront.catalog])
  const visible = storefront.catalog.filter((item) => {
    if (category !== 'all' && item.category !== category) return false
    if (occasion !== 'all' && item.occasion !== occasion) return false
    if (fulfillmentFilter !== 'all' && item.fulfillment !== 'both' && item.fulfillment !== fulfillmentFilter) return false
    return true
  })
  const subtotal = cart.reduce((total, line) => total + line.item.priceCents * line.quantity, 0)
  const deliveryFee = fulfillment === 'local_delivery'
    ? (subtotal >= storefront.bakery.storefront.freeDeliveryOverCents ? 0 : storefront.bakery.storefront.deliveryFeeCents)
    : 0

  function addItem(item: PublicCatalogItem) {
    setCart((current) => {
      const existing = current.find((line) => line.item.id === item.id)
      if (existing) {
        return current.map((line) => line.item.id === item.id ? { ...line, quantity: line.quantity + 1 } : line)
      }
      return [...current, { item, quantity: 1 }]
    })
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setSuccess('')
    if (!fulfillment) {
      setError('Choose pickup or local delivery.')
      return
    }
    if (demo) {
      setSuccess('Demo request saved on this page only. Live bakery shops store requests in the workspace.')
      setCart([])
      return
    }
    setPending(true)
    const response = await fetch(`/api/storefront/${slug}/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName,
        email,
        phone,
        fulfillment,
        preferredDate,
        notes,
        items: cart.map((line) => ({ catalogItemId: line.item.id, quantity: line.quantity })),
      }),
    })
    const payload = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(payload.error || 'Could not send the request.')
      return
    }
    setSuccess(payload.request?.status === 'waitlisted'
      ? 'This date is at capacity, so the request was waitlisted. The bakery will follow up if space opens. No payment was taken.'
      : 'Request sent. The bakery will confirm availability and pricing. No payment was taken.')
    setCart([])
  }

  return (
    <AppChrome
      className="shop"
      styles={shopStyles}
      footerNote={storefront.bakery.locations.map((location) => `${location.name} · ${location.city}, ${location.region}`).join(' · ') || storefront.bakery.name}
    >
      {storefront.bakery.storefront.banner ? <div className="banner">{storefront.bakery.storefront.banner}</div> : null}
      <main>
        <p className="shop-kicker">{storefront.bakery.name} · Shop</p>
        <h1>{storefront.bakery.storefront.headline}</h1>
        <p>{storefront.bakery.storefront.intro}</p>
        <p>{storefront.bakery.storefront.pickupNote} {storefront.bakery.storefront.deliveryNote}</p>
        <div className="layout">
          <div>
            <div className="filters">
              <label>Category
                <select value={category} onChange={(event) => setCategory(event.target.value)}>
                  {categories.map((value) => <option key={value} value={value}>{value === 'all' ? 'Category: all' : value}</option>)}
                </select>
              </label>
              <label>Occasion
                <select value={occasion} onChange={(event) => setOccasion(event.target.value)}>
                  {occasions.map((value) => <option key={value} value={value}>{value === 'all' ? 'Occasion: all' : value}</option>)}
                </select>
              </label>
              <label>Fulfillment
                <select value={fulfillmentFilter} onChange={(event) => setFulfillmentFilter(event.target.value)}>
                  <option value="all">Fulfillment: all</option>
                  <option value="pickup">Pickup</option>
                  <option value="local_delivery">Local delivery</option>
                </select>
              </label>
            </div>
            <div className="grid">
              {visible.map((item) => (
                <article className="card" key={item.id}>
                  {photoSrc(item, slug) ? <img src={photoSrc(item, slug)} alt={item.name} /> : <div />}
                  <small>{item.category}</small>
                  <h3>{item.name}</h3>
                  <p>{item.description}</p>
                  <p className="price">Starting at {money(item.priceCents)}</p>
                  {item.priceNote ? <small>{item.priceNote}</small> : null}
                  <small>{item.noticeLabel}</small>
                  <small>{item.fulfillment === 'both' ? 'Pickup · Local delivery' : item.fulfillment === 'pickup' ? 'Pickup' : 'Local delivery'}</small>
                  <button type="button" onClick={() => addItem(item)}>{item.ctaLabel}</button>
                </article>
              ))}
            </div>
          </div>
          <form className="request" onSubmit={onSubmit}>
            <h2>Your request</h2>
            {cart.length === 0 ? <p>No items in cart</p> : cart.map((line) => (
              <div key={line.item.id}>
                <strong>{line.item.name}</strong> · {line.quantity} · {money(line.item.priceCents * line.quantity)}
                <button type="button" className="secondary" onClick={() => setCart((current) => current.filter((entry) => entry.item.id !== line.item.id))}>Remove</button>
              </div>
            ))}
            <p>{storefront.bakery.storefront.replyNote}</p>
            <p>Estimated subtotal: {money(subtotal)}</p>
            <p>Estimated delivery fee: {money(deliveryFee)}</p>
            <p>Estimated total: {money(subtotal + deliveryFee)}</p>
            {storefront.bakery.storefront.depositPercent > 0 ? (
              <p>The bakery may ask for a {storefront.bakery.storefront.depositPercent}% deposit after confirming. This page does not collect payment.</p>
            ) : null}
            <p>If a date is at capacity, your request may be waitlisted. No payment is taken.</p>
            <label>Full name<input value={customerName} onChange={(event) => setCustomerName(event.target.value)} required /></label>
            <label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
            <label>Phone<input value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
            <label>Fulfillment
              <select value={fulfillment} onChange={(event) => setFulfillment(event.target.value as FulfillmentType)} required>
                <option value="">Select fulfillment type</option>
                <option value="pickup">Pickup</option>
                <option value="local_delivery">Local delivery</option>
              </select>
            </label>
            <label>Preferred date<input type="date" value={preferredDate} min={storefront.bakery.storefront.earliestRequestDate || undefined} onChange={(event) => setPreferredDate(event.target.value)} required /></label>
            <label>Notes<textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Notes, event details, dietary requests..." /></label>
            {error ? <p className="error">{error}</p> : null}
            {success ? <p className="ok">{success}</p> : null}
            <button type="submit" disabled={pending || cart.length === 0}>{pending ? 'Sending…' : 'Request this order'}</button>
          </form>
        </div>
      </main>
    </AppChrome>
  )
}
