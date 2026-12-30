'use client'

import { FormEvent, useState } from 'react'
import { typedCents, typedNumber } from '@/lib/workspace/typedNumber'
import type { Location, StorefrontSettings } from '@/lib/workspace/types'

const dollars = (cents: number) => (cents / 100).toFixed(2)

export function WorkspaceStorefrontForm({ settings, canWrite, locations, emailReady, remindersReady }: { settings: StorefrontSettings; canWrite: boolean; locations: Location[]; emailReady: boolean; remindersReady: boolean }) {
  const [draft, setDraft] = useState(settings)
  const [deliveryFee, setDeliveryFee] = useState(dollars(settings.deliveryFeeCents))
  const [freeOver, setFreeOver] = useState(dollars(settings.freeDeliveryOverCents))
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [pending, setPending] = useState(false)
  const [windows, setWindows] = useState<Record<string, string>>(() => Object.fromEntries(locations.map(location => [location.id, (settings.pickupWindows?.[location.id] ?? []).join('\n')])))
  const [limits, setLimits] = useState<Record<string, string>>(() => Object.fromEntries(locations.map(location => [location.id, String(settings.dailyItemLimits?.[location.id] ?? 0)])))

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    setSaved('')
    const response = await fetch('/api/workspace/storefront', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...draft,
        deliveryFeeCents: typedCents(deliveryFee),
        freeDeliveryOverCents: typedCents(freeOver),
        depositPercent: Math.round(Number(draft.depositPercent)),
        pickupWindows: Object.fromEntries(locations.map(location => [location.id, (windows[location.id] ?? '').split('\n').map(row => row.trim()).filter(Boolean)])),
        dailyItemLimits: Object.fromEntries(locations.map(location => [location.id, typedNumber(limits[location.id] ?? '0')])),
      }),
    })
    const payload = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(payload.error || 'Could not save the shop settings.')
      return
    }
    setDraft(payload.bakery.storefront)
    setDeliveryFee(dollars(payload.bakery.storefront.deliveryFeeCents))
    setFreeOver(dollars(payload.bakery.storefront.freeDeliveryOverCents))
    setSaved('Shop settings saved.')
  }

  if (!canWrite) {
    return <p>Your shop is {settings.enabled ? 'open' : 'closed'}. Owners and managers change these settings.</p>
  }

  return (
    <form onSubmit={onSubmit}>
      <label className="agree">
        <input type="checkbox" checked={draft.enabled} onChange={(event) => setDraft((current) => ({ ...current, enabled: event.target.checked }))} />
        My shop is open for requests
      </label>
      <label>Headline<input value={draft.headline} onChange={(event) => setDraft((current) => ({ ...current, headline: event.target.value }))} required /></label>
      <label>Welcome message<textarea value={draft.intro} onChange={(event) => setDraft((current) => ({ ...current, intro: event.target.value }))} rows={3} /></label>
      <label>Pickup note<input value={draft.pickupNote} onChange={(event) => setDraft((current) => ({ ...current, pickupNote: event.target.value }))} /></label>
      <label className="agree"><input type="checkbox" checked={draft.autoConfirmFixed === true} onChange={event => setDraft(current => ({ ...current, autoConfirmFixed: event.target.checked }))} />Automatically confirm fixed-price pickup orders when they fit capacity</label>
      <p className="muted">Use this when your displayed prices include applicable taxes and charges. Customers pay separately. Custom-price and delivery requests still need your review. Confirmation email requires order email to be configured.</p>
      {!emailReady ? <p className="muted">Order email is not configured. Customers will need to save their order status link.</p> : null}
      <label className="agree"><input type="checkbox" checked={draft.pickupReminders === true} disabled={!remindersReady && !draft.pickupReminders} onChange={event => setDraft(current => ({ ...current, pickupReminders: event.target.checked }))} />Email reminders for confirmed pickup orders</label>
      <p className="muted">Reminders are scheduled around noon the day before and 8 AM on pickup day in your bakery’s time zone. Order email and scheduled jobs must be configured.</p>
      {!remindersReady ? <p className="muted">Pickup reminders are unavailable until order email and scheduled jobs are configured.</p> : null}
      <details>
        <summary>Pickup windows by location</summary>
        <p className="muted">Enter one window per line, such as 10 AM–11 AM. These windows apply every day at this location. Leave blank to arrange the time directly.</p>
        {locations.map(location => <label key={location.id}>{location.name} pickup windows
          <textarea value={windows[location.id] ?? ''} rows={3} onChange={event => setWindows(current => ({ ...current, [location.id]: event.target.value }))} placeholder={'10 AM–11 AM\n11 AM–12 PM'} />
        </label>)}
        {locations.map(location => <label key={'limit-' + location.id}>{location.name}: maximum total items per day
          <input inputMode="numeric" value={limits[location.id] ?? '0'} onChange={event => setLimits(current => ({ ...current, [location.id]: event.target.value }))} />
        </label>)}
        <p className="muted">This limit counts product quantities across the whole menu. Zero means no overall daily limit; individual product limits still apply.</p>
        <label className="agree"><input type="checkbox" checked={draft.showRemaining === true} onChange={event => setDraft(current => ({ ...current, showRemaining: event.target.checked }))} />Show customers the remaining quantity after they choose a date and location</label>
      </details>
      <details>
      <summary>Delivery and deposits</summary>
      <label>Delivery note<input value={draft.deliveryNote} onChange={(event) => setDraft((current) => ({ ...current, deliveryNote: event.target.value }))} /></label>
      <div className="row">
        <label>Delivery fee in dollars<input value={deliveryFee} inputMode="decimal" onChange={(event) => setDeliveryFee(event.target.value)} /></label>
        <label>Free delivery on orders over, in dollars<input value={freeOver} inputMode="decimal" onChange={(event) => setFreeOver(event.target.value)} /></label>
      </div>
      <label>Deposit, as a percent of the order<input value={draft.depositPercent} inputMode="numeric" onChange={(event) => setDraft((current) => ({ ...current, depositPercent: Number(event.target.value.replace(/\D/g, '')) }))} /></label>
      </details>
      <details>
      <summary>More options</summary>
      <label>Announcement at the top of your shop<textarea value={draft.banner} onChange={(event) => setDraft((current) => ({ ...current, banner: event.target.value }))} rows={2} /></label>
      <label>Message after someone sends a request<textarea value={draft.replyNote} onChange={(event) => setDraft((current) => ({ ...current, replyNote: event.target.value }))} rows={3} /></label>
      <label>Earliest request date<input type="date" value={draft.earliestRequestDate} onChange={(event) => setDraft((current) => ({ ...current, earliestRequestDate: event.target.value }))} /></label>
      <div className="row">
        <label>Shop opens on<input type="date" value={draft.shopAvailableFrom} onChange={(event) => setDraft((current) => ({ ...current, shopAvailableFrom: event.target.value }))} /></label>
        <label>Shop closes after<input type="date" value={draft.shopAvailableUntil} onChange={(event) => setDraft((current) => ({ ...current, shopAvailableUntil: event.target.value }))} /></label>
      </div>
      <p className="muted">Outside these dates your shop page says it’s closed. Leave them empty to keep it open.</p>
      <div className="row">
        <label>Seasonal products start<input type="date" value={draft.seasonalStartsOn} onChange={(event) => setDraft((current) => ({ ...current, seasonalStartsOn: event.target.value }))} /></label>
        <label>Seasonal products end<input type="date" value={draft.seasonalEndsOn} onChange={(event) => setDraft((current) => ({ ...current, seasonalEndsOn: event.target.value }))} /></label>
      </div>
      <label>Seasonal headline<input value={draft.seasonalHeadline} onChange={(event) => setDraft((current) => ({ ...current, seasonalHeadline: event.target.value }))} /></label>
      <p className="muted">Products marked seasonal show on your shop only between these dates.</p>
      </details>
      {error ? <p className="error" role="alert">{error}</p> : null}
      {saved ? <p className="ok" role="status">{saved}</p> : null}
      <button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save shop settings'}</button>
    </form>
  )
}
