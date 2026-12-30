'use client'

import { FormEvent, useMemo, useState } from 'react'
import { AppChrome } from '@/components/brand/AppChrome'
import { ChatBubble, ChatOpener } from '@/components/shop/ChatBubble'
import { shopStyles } from '@/components/shop/shop.css'
import { SAMPLE_CHAT, type ChatLink } from '@/lib/social/chatLinks'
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
  chat = [],
}: {
  storefront: PublicStorefront
  slug?: string
  demo?: boolean
  chat?: ChatLink[]
}) {
  const chatLinks = demo ? SAMPLE_CHAT : chat
  const [category, setCategory] = useState('all')
  const [occasion, setOccasion] = useState('all')
  const [fulfillmentFilter, setFulfillmentFilter] = useState('all')
  const [cart, setCart] = useState<CartLine[]>([])
  const [customerName, setCustomerName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [fulfillment, setFulfillment] = useState<FulfillmentType | ''>('')
  const [locationId, setLocationId] = useState(storefront.bakery.locations.length === 1 ? storefront.bakery.locations[0]?.id ?? '' : '')
  const [preferredDate, setPreferredDate] = useState(storefront.bakery.storefront.earliestRequestDate)
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [statusPath, setStatusPath] = useState('')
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
    setStatusPath('')
    if (!fulfillment) {
      setError('Choose pickup or local delivery.')
      return
    }
    if (storefront.bakery.locations.length > 1 && !locationId) {
      setError('Choose a bakery location.')
      return
    }
    if (demo) {
      setSuccess('This is a sample shop, so nothing was sent. In a real shop, the bakery would see this request in its orders.')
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
        locationId,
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
    setStatusPath(typeof payload.statusPath === 'string' ? payload.statusPath : '')
    setCart([])
  }

  return (
    <AppChrome
      className="shop"
      styles={shopStyles}
      earlyAccessHref={demo ? '/#early-access' : undefined}
      footerNote={storefront.bakery.locations.map((location) => `${location.name} · ${location.city}, ${location.region}`).join(' · ') || storefront.bakery.name}
    >
      {storefront.bakery.storefront.banner ? <div className="banner">{storefront.bakery.storefront.banner}</div> : null}
      <main id="main-content">
        <p className="shop-kicker">{storefront.bakery.logoId && slug ? <img src={`/api/storefront/${slug}/photos/${storefront.bakery.logoId}`} alt="" /> : null}{storefront.bakery.name} · Shop</p>
        <h1>{storefront.bakery.storefront.headline}</h1>
        <p>{storefront.bakery.storefront.intro}</p>
        <p>{storefront.bakery.storefront.pickupNote} {storefront.bakery.storefront.deliveryNote}</p>
        <div className="layout">
          <div>
            <div className="filters">
              <label htmlFor="shop-filter-category">Category
                <select id="shop-filter-category" value={category} onChange={(event) => setCategory(event.target.value)}>
                  {categories.map((value) => <option key={value} value={value}>{value === 'all' ? 'Category: all' : value}</option>)}
                </select>
              </label>
              <label htmlFor="shop-filter-occasion">Occasion
                <select id="shop-filter-occasion" value={occasion} onChange={(event) => setOccasion(event.target.value)}>
                  {occasions.map((value) => <option key={value} value={value}>{value === 'all' ? 'Occasion: all' : value}</option>)}
                </select>
              </label>
              <label htmlFor="shop-filter-fulfillment">Fulfillment
                <select id="shop-filter-fulfillment" value={fulfillmentFilter} onChange={(event) => setFulfillmentFilter(event.target.value)}>
                  <option value="all">Fulfillment: all</option>
                  <option value="pickup">Pickup</option>
                  <option value="local_delivery">Local delivery</option>
                </select>
              </label>
            </div>
            {storefront.catalog.length === 0 ? <p>There’s nothing to order here yet. Please check back soon.</p> : null}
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
                  <button type="button" onClick={() => addItem(item)} aria-label={`${item.ctaLabel}: ${item.name}`}>{item.ctaLabel}</button>
                </article>
              ))}
            </div>
          </div>
          <form className="request" onSubmit={onSubmit} aria-labelledby="shop-request-heading">
            <h2 id="shop-request-heading">Your request</h2>
            {cart.length === 0 ? <p>Nothing added yet.</p> : (
              <ul className="cart-lines">
                {cart.map((line) => (
                  <li key={line.item.id}>
                    <strong>{line.item.name}</strong> · {line.quantity} · {money(line.item.priceCents * line.quantity)}
                    <button type="button" className="secondary" aria-label={`Remove ${line.item.name} from cart`} onClick={() => setCart((current) => current.filter((entry) => entry.item.id !== line.item.id))}>Remove</button>
                  </li>
                ))}
              </ul>
            )}
            <p>{storefront.bakery.storefront.replyNote}</p>
            <p>Estimated subtotal: {money(subtotal)}</p>
            <p>Estimated delivery fee: {money(deliveryFee)}</p>
            <p>Estimated total: {money(subtotal + deliveryFee)}</p>
            {storefront.bakery.storefront.depositPercent > 0 ? (
              <p>The bakery may ask for a {storefront.bakery.storefront.depositPercent}% deposit after confirming. This page does not collect payment.</p>
            ) : null}
            <p>If a date is at capacity, your request may be waitlisted. No payment is taken.</p>
            <label htmlFor="shop-customer-name">Full name<input id="shop-customer-name" autoComplete="name" value={customerName} onChange={(event) => setCustomerName(event.target.value)} required /></label>
            <label htmlFor="shop-customer-email">Email<input id="shop-customer-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
            <label htmlFor="shop-customer-phone">Phone<input id="shop-customer-phone" type="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} /></label>
            <label htmlFor="shop-request-fulfillment">Fulfillment
              <select id="shop-request-fulfillment" value={fulfillment} onChange={(event) => setFulfillment(event.target.value as FulfillmentType)} required>
                <option value="">Select fulfillment type</option>
                <option value="pickup">Pickup</option>
                <option value="local_delivery">Local delivery</option>
              </select>
            </label>
            {storefront.bakery.locations.length > 1 ? (
              <label htmlFor="shop-request-location">Location
                <select id="shop-request-location" value={locationId} onChange={(event) => setLocationId(event.target.value)} required>
                  <option value="">Select a location</option>
                  {storefront.bakery.locations.map((location) => (
                    <option key={location.id} value={location.id}>{location.name} · {location.city}, {location.region}</option>
                  ))}
                </select>
              </label>
            ) : storefront.bakery.locations[0] ? (
              <p className="muted">Location: {storefront.bakery.locations[0].name} · {storefront.bakery.locations[0].city}, {storefront.bakery.locations[0].region}</p>
            ) : null}
            <label htmlFor="shop-request-date">Preferred date<input id="shop-request-date" type="date" value={preferredDate} min={storefront.bakery.storefront.earliestRequestDate || undefined} onChange={(event) => setPreferredDate(event.target.value)} required /></label>
            <label htmlFor="shop-request-notes">Flavor, colors, message and size<textarea id="shop-request-notes" value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Chocolate, pink and white, “Happy birthday Sam”, serves 12. Add any allergies." /></label>
            {error ? <p className="error" role="alert">{error}</p> : null}
            {success ? <p className="ok" role="status">{success}</p> : null}
            {statusPath ? <a className="shop-action" href={statusPath}>View order status</a> : null}
            <button type="submit" disabled={pending || cart.length === 0}>{pending ? 'Sending…' : 'Request this order'}</button>
            {chatLinks.length ? <ChatOpener /> : null}
          </form>
        </div>
      </main>
      <ChatBubble name={storefront.bakery.name} links={chatLinks} sample={demo} avoid="form.request" />
    </AppChrome>
  )
}
