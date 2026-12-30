'use client'

import { FormEvent, useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import { ChatBubble, ChatOpener } from '@/components/shop/ChatBubble'
import { shopStyles } from '@/components/shop/shop.css'
import { trackShopEvent } from '@/lib/workspace/shopEvents'
import { orderReference } from '@/lib/workspace/orderReference'
import { SAMPLE_CHAT, type ChatLink } from '@/lib/social/chatLinks'
import type { FulfillmentType, PublicBakeryAdsTags, PublicCatalogItem, PublicStorefront } from '@/lib/workspace/types'

interface CartLine {
  item: PublicCatalogItem
  quantity: number
}

function money(cents: number) {
  return '$' + (cents / 100).toFixed(2)
}

function photoSrc(item: PublicCatalogItem, slug?: string) {
  if (item.photoId && slug) return '/api/storefront/' + encodeURIComponent(slug) + '/photos/' + encodeURIComponent(item.photoId)
  return item.photoUrl
}

export function ShopClient({
  storefront,
  slug,
  demo = false,
  chat = [],
  adsTags,
}: {
  storefront: PublicStorefront
  slug?: string
  demo?: boolean
  chat?: ChatLink[]
  adsTags?: PublicBakeryAdsTags
}) {
  const chatLinks = demo ? SAMPLE_CHAT : chat
  const [category, setCategory] = useState('all')
  const [cart, setCart] = useState<CartLine[]>([])
  const [customerName, setCustomerName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [fulfillment, setFulfillment] = useState<FulfillmentType | ''>('')
  const [locationId, setLocationId] = useState(storefront.bakery.locations.length === 1 ? storefront.bakery.locations[0]?.id ?? '' : '')
  const [preferredDate, setPreferredDate] = useState(storefront.bakery.storefront.earliestRequestDate)
  const [pickupWindow, setPickupWindow] = useState('')
  const [allowWaitlist, setAllowWaitlist] = useState(false)
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [statusPath, setStatusPath] = useState('')
  const [pending, setPending] = useState(false)
  const [copiedProduct, setCopiedProduct] = useState('')
  const [remaining, setRemaining] = useState<Record<string, number | null> | null>(null)
  const seen = useRef(new Set<string>())
  const started = useRef(false)

  const categories = ['all', ...new Set(storefront.catalog.map(item => item.category).filter(Boolean))]
  const visible = storefront.catalog.filter(item => category === 'all' || item.category === category)
  const subtotal = cart.reduce((total, line) => total + line.item.priceCents * line.quantity, 0)
  const deliveryFee = fulfillment === 'local_delivery'
    ? (subtotal >= storefront.bakery.storefront.freeDeliveryOverCents ? 0 : storefront.bakery.storefront.deliveryFeeCents)
    : 0
  const count = cart.reduce((total, line) => total + line.quantity, 0)
  const hasStartingPrices = cart.some(line => line.item.pricingType !== 'fixed')
  const autoOrder = storefront.bakery.storefront.autoConfirmFixed === true && fulfillment === 'pickup' && cart.length > 0 && !hasStartingPrices
  const windows = storefront.bakery.storefront.pickupWindows?.[locationId] ?? []
  const accent = /^#[0-9a-f]{6}$/i.test(storefront.bakery.branding.primaryColor) ? storefront.bakery.branding.primaryColor : '#344ddb'
  const hero = storefront.catalog.find(item => photoSrc(item, slug))

  useEffect(() => {
    setRemaining(null)
    if (demo || !slug || !storefront.bakery.storefront.showRemaining || !preferredDate || !locationId) return
    const controller = new AbortController()
    const query = new URLSearchParams({ date: preferredDate, location: locationId })
    void fetch('/api/storefront/' + encodeURIComponent(slug) + '/availability?' + query.toString(), { signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(payload => { if (payload?.remaining) setRemaining(payload.remaining) })
      .catch(() => undefined)
    return () => controller.abort()
  }, [demo, slug, storefront.bakery.storefront.showRemaining, preferredDate, locationId])

  function track(event: 'ViewContent' | 'AddToCart' | 'InitiateCheckout' | 'Lead', details?: Record<string, unknown>) {
    if (!demo && slug && adsTags) trackShopEvent(slug, adsTags, event, details)
  }

  function viewItem(item: PublicCatalogItem) {
    if (seen.current.has(item.id)) return
    seen.current.add(item.id)
    track('ViewContent', { content_ids: [item.id], content_type: 'product', ...(item.pricingType === 'fixed' && { currency: 'USD', value: item.priceCents / 100 }) })
  }

  function startCheckout() {
    if (started.current || cart.length === 0) return
    started.current = true
    track('InitiateCheckout', { content_ids: cart.map(line => line.item.id), content_type: 'product', num_items: count })
  }

  function addItem(item: PublicCatalogItem) {
    viewItem(item)
    track('AddToCart', { content_ids: [item.id], content_type: 'product', ...(item.pricingType === 'fixed' && { currency: 'USD', value: item.priceCents / 100 }) })
    setSuccess('')
    setStatusPath('')
    setCart(current => {
      const existing = current.find(line => line.item.id === item.id)
      if (existing) return current.map(line => line.item.id === item.id ? { ...line, quantity: Math.min(100, line.quantity + 1) } : line)
      return [...current, { item, quantity: 1 }]
    })
  }

  function changeQuantity(id: string, change: number) {
    setCart(current => current.flatMap(line => {
      if (line.item.id !== id) return [line]
      const quantity = Math.min(100, line.quantity + change)
      return quantity > 0 ? [{ ...line, quantity }] : []
    }))
  }

  async function copyProductLink(event: MouseEvent<HTMLAnchorElement>, item: PublicCatalogItem) {
    if (!navigator.clipboard?.writeText) return
    event.preventDefault()
    const link = new URL(window.location.pathname, window.location.origin)
    link.searchParams.set('product', item.id)
    link.hash = 'product-' + item.id
    try { await navigator.clipboard.writeText(link.href); setCopiedProduct(item.id) }
    catch { setCopiedProduct('error:' + item.id) }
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
      setSuccess(autoOrder ? 'Sample order confirmed for this preview. Nothing was sent or paid.' : 'This is a sample shop. Nothing was sent or paid. A real bakery would receive your request.')
      setCart([])
      return
    }
    setPending(true)
    try {
      const response = await fetch('/api/storefront/' + encodeURIComponent(slug || '') + '/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName, email, phone, fulfillment, preferredDate, locationId, pickupWindow, allowWaitlist, notes,
          items: cart.map(line => ({ catalogItemId: line.item.id, quantity: line.quantity, expectedUnitPriceCents: line.item.priceCents })),
        }),
      })
      const payload = await response.json()
      if (!response.ok) {
        setError(response.status >= 500 ? 'We could not confirm whether your request went through. Please contact the bakery before trying again.' : payload.error || 'Could not send the request.')
        return
      }
      const reference = typeof payload.request?.id === 'string' ? orderReference(payload.request.id) : ''
      const confirmed = payload.request?.status === 'confirmed'
      const hasStatusLink = typeof payload.statusPath === 'string' && payload.statusPath.length > 0
      const emailMessage = payload.confirmationEmail === 'sent' ? 'A confirmation email was sent.'
        : payload.confirmationEmail === 'unknown' ? 'A confirmation email may have been sent; check with the bakery if needed.'
          : hasStatusLink ? 'Save the order link below; a confirmation email could not be sent.' : 'Contact the bakery for your order details; a confirmation email could not be sent.'
      const prefix = reference ? (confirmed ? 'Order ' : 'Request ') + reference + (confirmed ? ' confirmed. ' : ' received. ') : confirmed ? 'Order confirmed. ' : 'Request received. '
      setSuccess(prefix + (payload.request?.status === 'waitlisted'
        ? 'You are on the waitlist; the bakery will contact you if space opens. No payment was taken.'
        : confirmed ? 'Pay the bakery separately. ' + emailMessage
          : 'The bakery will confirm your order and pickup details. No payment was taken.'))
      setStatusPath(typeof payload.statusPath === 'string' ? payload.statusPath : '')
      track('Lead', { content_type: 'product', content_ids: cart.map(line => line.item.id) })
      setCart([])
      started.current = false
    } catch {
      setError('We could not confirm whether your request went through. Please contact the bakery before trying again.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="shop" style={{ '--shop-accent': accent } as CSSProperties}>
      <style dangerouslySetInnerHTML={{ __html: shopStyles }} />
      <a className="skip-link" href="#main-content">Skip to products</a>
      <header className="shop-header">
        <a className="brand" href="#main-content">
          {storefront.bakery.logoId && slug ? <img src={'/api/storefront/' + encodeURIComponent(slug) + '/photos/' + encodeURIComponent(storefront.bakery.logoId)} alt="" /> : <span className="brand-mark" aria-hidden="true">{storefront.bakery.name.slice(0, 1)}</span>}
          <span>{storefront.bakery.name}<small>Bakery shop</small></span>
        </a>
        <nav aria-label="Shop navigation"><a href="#products">Shop</a><a href="#shop-request-heading" onClick={startCheckout}>Your request{count ? ' (' + count + ')' : ''}</a></nav>
      </header>
      {storefront.bakery.storefront.banner ? <div className="banner">{storefront.bakery.storefront.banner}</div> : null}
      <main id="main-content">
        <section className="shop-hero">
          <div className="hero-copy">
            <p className="eyebrow">Fresh from {storefront.bakery.name}</p>
            <h1>{storefront.bakery.storefront.headline}</h1>
            <p>{storefront.bakery.storefront.intro}</p>
            <a className="hero-action" href="#products">Explore the menu <span aria-hidden="true">→</span></a>
          </div>
          {hero ? <img src={photoSrc(hero, slug)} alt={hero.name} className="hero-photo" /> : null}
        </section>
        <div className="shop-info">
          <span><strong>Pickup</strong> {storefront.bakery.storefront.pickupNote || 'Contact the bakery for details.'}</span>
          {storefront.bakery.storefront.deliveryNote ? <span><strong>Delivery</strong> {storefront.bakery.storefront.deliveryNote}</span> : null}
        </div>
        <div className="layout">
          <section id="products" aria-labelledby="products-heading">
            <div className="section-heading"><div><p className="eyebrow">Made for you</p><h2 id="products-heading">Shop our menu</h2></div><p>Choose your favorites, then send your request.</p></div>
            <div className="category-list" aria-label="Product categories">
              {categories.map(value => <button key={value} type="button" className={category === value ? 'category active' : 'category'} aria-pressed={category === value} onClick={() => setCategory(value)}>{value === 'all' ? 'All products' : value}</button>)}
            </div>
            {storefront.catalog.length === 0 ? <p>There’s nothing to order here yet. Please check back soon.</p> : null}
            <div className="grid">
              {visible.map(item => (
                <article className="card" key={item.id} id={'product-' + item.id}>
                  <a href={'#product-' + encodeURIComponent(item.id)} onClick={() => viewItem(item)} aria-label={'View ' + item.name}>
                    {photoSrc(item, slug) ? <img src={photoSrc(item, slug)} alt={item.name} loading="lazy" /> : <div className="photo-placeholder" aria-hidden="true">Freshly made</div>}
                  </a>
                  <div className="product-copy">
                    <span className="product-category">{item.category}</span>
                    <h3>{item.name}</h3>
                    <p>{item.description}</p>
                    <div className="product-price">{item.pricingType === 'fixed' ? money(item.priceCents) : 'Starting at ' + money(item.priceCents)}</div>
                    {item.priceNote ? <small>{item.priceNote}</small> : null}
                    <small>{item.noticeLabel}</small>
                    {item.availableWeekdays?.length ? <small>Available {item.availableWeekdays.map(day => day[0].toUpperCase() + day.slice(1)).join(', ')}</small> : null}
                    {item.availableFrom || item.availableUntil ? <small>Pickup or delivery {item.availableFrom ? 'from ' + item.availableFrom : ''}{item.availableFrom && item.availableUntil ? ' ' : ''}{item.availableUntil ? 'through ' + item.availableUntil : ''}</small> : null}
                    {item.orderBy ? <small>Order by {item.orderBy}</small> : null}
                    <small>{item.fulfillment === 'both' ? 'Pickup · Local delivery' : item.fulfillment === 'pickup' ? 'Pickup' : 'Local delivery'}</small>
                    <button type="button" onClick={() => addItem(item)} aria-label={(item.pricingType === 'fixed' && storefront.bakery.storefront.autoConfirmFixed ? 'Add to order' : item.ctaLabel) + ': ' + item.name}>{item.pricingType === 'fixed' && storefront.bakery.storefront.autoConfirmFixed ? 'Add to order' : item.ctaLabel}</button>
                    <a className="share-product" href={'?product=' + encodeURIComponent(item.id) + '#product-' + encodeURIComponent(item.id)} onClick={event => { viewItem(item); void copyProductLink(event, item) }}>Copy product link</a>
                    {copiedProduct === item.id ? <small role="status">Product link copied.</small> : null}
                    {copiedProduct === 'error:' + item.id ? <small role="status">Press and hold the link to copy it.</small> : null}
                  </div>
                </article>
              ))}
            </div>
          </section>
          <form className="request" onSubmit={onSubmit} aria-labelledby="shop-request-heading">
            <div className="request-header"><div><p className="eyebrow">Your favorites</p><h2 id="shop-request-heading">{autoOrder ? 'Your pickup order' : 'Your request'}</h2></div><span>{count}</span></div>
            {cart.length === 0 ? <p className="empty-cart">Your request is empty. Choose something from the menu to get started.</p> : (
              <>
                <ul className="cart-lines">
                  {cart.map(line => (
                    <li key={line.item.id}>
                      <div><strong>{line.item.name}</strong><small>{money(line.item.priceCents * line.quantity)}{line.item.pricingType !== 'fixed' ? ' starting price' : ''}</small></div>
                      <div className="quantity">
                        <button type="button" className="quantity-button" aria-label={'Decrease quantity of ' + line.item.name} onClick={() => changeQuantity(line.item.id, -1)}>−</button>
                        <span aria-label={'Quantity ' + line.quantity}>{line.quantity}</span>
                        <button type="button" className="quantity-button" aria-label={'Increase quantity of ' + line.item.name} onClick={() => changeQuantity(line.item.id, 1)}>+</button>
                      </div>
                      <button type="button" className="remove" aria-label={'Remove ' + line.item.name + ' from cart'} onClick={() => setCart(current => current.filter(entry => entry.item.id !== line.item.id))}>Remove</button>
                    </li>
                  ))}
                </ul>
                <div className="totals">
                  <p><span>{hasStartingPrices ? 'Estimated subtotal' : 'Subtotal'}</span><strong>{money(subtotal)}</strong></p>
                  {fulfillment === 'local_delivery' ? <p><span>Estimated delivery</span><strong>{money(deliveryFee)}</strong></p> : null}
                  <p><span>{autoOrder ? 'Total due to bakery' : 'Estimated total'}</span><strong>{money(subtotal + deliveryFee)}</strong></p>
                  <small>{autoOrder ? 'The bakery includes applicable taxes and charges in these prices.' : 'Taxes and additional charges, if applicable, are confirmed by the bakery.'}</small>
                </div>
                <p className="request-notice">{autoOrder ? 'If the items fit the bakery’s capacity, your pickup order is confirmed immediately. No payment is taken here; pay the bakery separately.' : storefront.bakery.storefront.replyNote}</p>
                {storefront.bakery.storefront.depositPercent > 0 ? <p>The bakery may ask for a {storefront.bakery.storefront.depositPercent}% deposit after confirming. No payment is taken here.</p> : null}
                <label htmlFor="shop-customer-name">Full name<input id="shop-customer-name" autoComplete="name" value={customerName} onFocus={startCheckout} onChange={event => setCustomerName(event.target.value)} required /></label>
                <label htmlFor="shop-customer-email">Email<input id="shop-customer-email" type="email" autoComplete="email" value={email} onFocus={startCheckout} onChange={event => setEmail(event.target.value)} required /></label>
                <label htmlFor="shop-customer-phone">Phone <small>(optional)</small><input id="shop-customer-phone" type="tel" autoComplete="tel" value={phone} onChange={event => setPhone(event.target.value)} /></label>
                <label htmlFor="shop-request-fulfillment">Pickup or delivery
                  <select id="shop-request-fulfillment" value={fulfillment} onChange={event => { setFulfillment(event.target.value as FulfillmentType); setPickupWindow('') }} required>
                    <option value="">Select an option</option><option value="pickup">Pickup</option><option value="local_delivery">Local delivery</option>
                  </select>
                </label>
                {storefront.bakery.locations.length > 1 ? (
                  <label htmlFor="shop-request-location">Bakery location
                    <select id="shop-request-location" value={locationId} onChange={event => { setLocationId(event.target.value); setPickupWindow('') }} required>
                      <option value="">Select a location</option>
                      {storefront.bakery.locations.map(location => <option key={location.id} value={location.id}>{location.name} · {location.city}, {location.region}</option>)}
                    </select>
                  </label>
                ) : storefront.bakery.locations[0] ? <p className="muted">Location: {storefront.bakery.locations[0].name} · {storefront.bakery.locations[0].city}, {storefront.bakery.locations[0].region}</p> : null}
                <label htmlFor="shop-request-date">Preferred date<input id="shop-request-date" type="date" value={preferredDate} min={storefront.bakery.storefront.earliestRequestDate || undefined} onChange={event => setPreferredDate(event.target.value)} required /></label>
                {fulfillment === 'pickup' && windows.length ? <label htmlFor="shop-request-window">Preferred pickup window
                  <select id="shop-request-window" value={pickupWindow} onChange={event => setPickupWindow(event.target.value)} required>
                    <option value="">Choose a window</option>{windows.map(window => <option key={window} value={window}>{window}</option>)}
                  </select>
                  <small>{autoOrder ? 'Your selected pickup window is included with the order.' : 'The bakery confirms the time with your request.'}</small>
                </label> : null}
                {remaining && cart.some(line => typeof remaining[line.item.id] === 'number') ? <div className="request-notice" aria-live="polite">
                  {cart.map(line => typeof remaining[line.item.id] === 'number' ? <p key={line.item.id}>{line.item.name}: {remaining[line.item.id]} currently available</p> : null)}
                  <small>Availability can change until your request is saved.</small>
                </div> : null}
                <label htmlFor="shop-request-notes">Flavor, colors, message and size<textarea id="shop-request-notes" value={notes} onChange={event => setNotes(event.target.value)} placeholder="Add any details or questions for the bakery." /></label>
                <label className="waitlist"><input type="checkbox" checked={allowWaitlist} onChange={event => setAllowWaitlist(event.target.checked)} />Join the waitlist if this date is full</label>
                <button type="submit" disabled={pending}>{pending ? 'Sending…' : autoOrder ? 'Place pickup order' : 'Send request'}</button>
              </>
            )}
            {error ? <p className="error" role="alert">{error}</p> : null}
            {success ? <p className="ok" role="status">{success}</p> : null}
            {statusPath ? <a className="shop-action" href={statusPath}>View order status</a> : null}
            {chatLinks.length ? <ChatOpener /> : null}
          </form>
        </div>
      </main>
      {count > 0 ? <a className="mobile-cart" href="#shop-request-heading" onClick={startCheckout}>View request · {count} {count === 1 ? 'item' : 'items'} <span>{money(subtotal)}</span></a> : null}
      <footer className="shop-footer"><span>{storefront.bakery.name} · {storefront.bakery.locations.map(location => location.city + ', ' + location.region).join(' · ')}</span><span><a href="/">Powered by DoughForge</a> · <a href="/privacy">Privacy</a></span></footer>
      <ChatBubble name={storefront.bakery.name} links={chatLinks} sample={demo} avoid="form.request" />
    </div>
  )
}
