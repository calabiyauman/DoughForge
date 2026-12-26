'use client'

import { FormEvent, useState } from 'react'
import type { StorefrontSettings } from '@/lib/workspace/types'

export function WorkspaceStorefrontForm({ settings, canWrite }: { settings: StorefrontSettings; canWrite: boolean }) {
  const [draft, setDraft] = useState(settings)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [pending, setPending] = useState(false)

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
        deliveryFeeCents: Math.round(Number(draft.deliveryFeeCents)),
        freeDeliveryOverCents: Math.round(Number(draft.freeDeliveryOverCents)),
        depositPercent: Math.round(Number(draft.depositPercent)),
      }),
    })
    const payload = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(payload.error || 'Could not save the shop settings.')
      return
    }
    setDraft(payload.bakery.storefront)
    setSaved('Shop settings saved.')
  }

  if (!canWrite) {
    return <p className="muted">Your role can view shop settings. Owners and managers edit the public shop.</p>
  }

  return (
    <form onSubmit={onSubmit}>
      <label>
        <input type="checkbox" checked={draft.enabled} onChange={(event) => setDraft((current) => ({ ...current, enabled: event.target.checked }))} />
        Public shop is open
      </label>
      <label>Headline<input value={draft.headline} onChange={(event) => setDraft((current) => ({ ...current, headline: event.target.value }))} required /></label>
      <label>Intro<textarea value={draft.intro} onChange={(event) => setDraft((current) => ({ ...current, intro: event.target.value }))} rows={3} /></label>
      <label>Banner<textarea value={draft.banner} onChange={(event) => setDraft((current) => ({ ...current, banner: event.target.value }))} rows={2} /></label>
      <label>Earliest request date<input type="date" value={draft.earliestRequestDate} onChange={(event) => setDraft((current) => ({ ...current, earliestRequestDate: event.target.value }))} /></label>
      <div className="row">
        <label>Shop available from<input type="date" value={draft.shopAvailableFrom} onChange={(event) => setDraft((current) => ({ ...current, shopAvailableFrom: event.target.value }))} /></label>
        <label>Shop available until<input type="date" value={draft.shopAvailableUntil} onChange={(event) => setDraft((current) => ({ ...current, shopAvailableUntil: event.target.value }))} /></label>
      </div>
      <p className="muted">After the until date in the bakery timezone, the public shop link shows a closed state. Leave the dates empty to keep the shop available.</p>
      <div className="row">
        <label>Seasonal window starts<input type="date" value={draft.seasonalStartsOn} onChange={(event) => setDraft((current) => ({ ...current, seasonalStartsOn: event.target.value }))} /></label>
        <label>Seasonal window ends<input type="date" value={draft.seasonalEndsOn} onChange={(event) => setDraft((current) => ({ ...current, seasonalEndsOn: event.target.value }))} /></label>
      </div>
      <label>Seasonal headline<input value={draft.seasonalHeadline} onChange={(event) => setDraft((current) => ({ ...current, seasonalHeadline: event.target.value }))} /></label>
      <p className="muted">Seasonal catalog items stay off the public shop outside this window. Inside the window, customers can request them. No payment is taken.</p>
      <label>Pickup note<input value={draft.pickupNote} onChange={(event) => setDraft((current) => ({ ...current, pickupNote: event.target.value }))} /></label>
      <label>Delivery note<input value={draft.deliveryNote} onChange={(event) => setDraft((current) => ({ ...current, deliveryNote: event.target.value }))} /></label>
      <div className="row">
        <label>Delivery fee cents<input value={draft.deliveryFeeCents} onChange={(event) => setDraft((current) => ({ ...current, deliveryFeeCents: Number(event.target.value) }))} /></label>
        <label>Free delivery over cents<input value={draft.freeDeliveryOverCents} onChange={(event) => setDraft((current) => ({ ...current, freeDeliveryOverCents: Number(event.target.value) }))} /></label>
      </div>
      <label>Deposit percent<input value={draft.depositPercent} onChange={(event) => setDraft((current) => ({ ...current, depositPercent: Number(event.target.value) }))} /></label>
      <label>Reply note<textarea value={draft.replyNote} onChange={(event) => setDraft((current) => ({ ...current, replyNote: event.target.value }))} rows={3} /></label>
      {error ? <p className="error">{error}</p> : null}
      {saved ? <p className="muted">{saved}</p> : null}
      <button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save shop settings'}</button>
    </form>
  )
}
