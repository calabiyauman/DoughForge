'use client'

import { FormEvent, useState } from 'react'
import type { AdSpendPlatform, AdSpendRecord, BakeryAdsSettings } from '@/lib/workspace/types'
import { AD_SPEND_PLATFORMS } from '@/lib/workspace/types'

function platformLabel(platform: AdSpendPlatform): string {
  switch (platform) {
    case 'meta':
      return 'Meta'
    case 'google':
      return 'Google'
    case 'other':
      return 'Other'
    default: {
      const exhaustive: never = platform
      return exhaustive
    }
  }
}

export function WorkspaceAdsForm({
  ads,
  adSpend,
  canWrite,
}: {
  ads: BakeryAdsSettings
  adSpend: AdSpendRecord[]
  canWrite: boolean
}) {
  const [draft, setDraft] = useState(ads)
  const [records, setRecords] = useState(adSpend)
  const [amount, setAmount] = useState('')
  const [spentOn, setSpentOn] = useState('')
  const [platform, setPlatform] = useState<AdSpendPlatform>('meta')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [pending, setPending] = useState(false)

  async function saveAds(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    setSaved('')
    const response = await fetch('/api/workspace/ads', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(draft),
    })
    const payload = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(payload.error || 'Could not save tracking IDs.')
      return
    }
    setDraft(payload.ads)
    setSaved('Tracking IDs saved. Tags load on this bakery’s public shop and site only after marketing consent.')
  }

  async function saveSpend(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    setSaved('')
    const amountCents = Math.round(Number(amount) * 100)
    const response = await fetch('/api/workspace/ad-spend', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amountCents, spentOn, platform, note }),
    })
    const payload = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(payload.error || 'Could not record ad spend.')
      return
    }
    setRecords((current) => [payload.adSpend, ...current])
    setAmount('')
    setNote('')
    setSaved('Ad spend recorded locally. Nothing was charged or sent to an ad platform.')
  }

  return (
    <div className="card">
      <h2>Ads tracking and spend</h2>
      <p>Store this bakery’s Meta Pixel and Google Ads IDs. Tags stay off until a visitor grants marketing consent, and they never use another bakery’s IDs. Local ad spend is a bakery-entered record, not a connected ad account.</p>
      {canWrite ? (
        <form onSubmit={saveAds}>
          <label>
            Meta Pixel ID
            <input value={draft.metaPixelId} onChange={(event) => setDraft({ ...draft, metaPixelId: event.target.value })} inputMode="numeric" autoComplete="off" />
          </label>
          <label>
            Google Ads ID
            <input value={draft.googleAdsId} onChange={(event) => setDraft({ ...draft, googleAdsId: event.target.value })} placeholder="AW-123456789" autoComplete="off" />
          </label>
          <label>
            Google conversion label
            <input value={draft.googleConversionLabel} onChange={(event) => setDraft({ ...draft, googleConversionLabel: event.target.value })} autoComplete="off" />
          </label>
          <button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save tracking IDs'}</button>
        </form>
      ) : (
        <p className="muted">Your role can view tracking IDs. Owners and managers edit them.</p>
      )}
      <p className="muted">
        Meta {draft.metaPixelId || 'not set'}
        {' · '}
        Google {draft.googleAdsId || 'not set'}
        {draft.googleConversionLabel ? ` · label ${draft.googleConversionLabel}` : ''}
      </p>
      {canWrite ? (
        <form onSubmit={saveSpend}>
          <div className="row">
            <label>
              Amount (USD)
              <input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" required />
            </label>
            <label>
              Date
              <input type="date" value={spentOn} onChange={(event) => setSpentOn(event.target.value)} required />
            </label>
          </div>
          <label>
            Platform
            <select value={platform} onChange={(event) => setPlatform(event.target.value as AdSpendPlatform)}>
              {AD_SPEND_PLATFORMS.map((value) => (
                <option key={value} value={value}>{platformLabel(value)}</option>
              ))}
            </select>
          </label>
          <label>
            Note
            <input value={note} onChange={(event) => setNote(event.target.value)} maxLength={200} />
          </label>
          <button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Record ad spend'}</button>
        </form>
      ) : null}
      {records.length === 0 ? <p className="muted">No local ad spend recorded yet.</p> : (
        <ul>
          {records.map((record) => (
            <li key={record.id}>
              {record.spentOn} · {platformLabel(record.platform)} · ${(record.amountCents / 100).toFixed(2)}
              {record.note ? ` · ${record.note}` : ''}
            </li>
          ))}
        </ul>
      )}
      {error ? <p className="error">{error}</p> : null}
      {saved ? <p className="ok">{saved}</p> : null}
    </div>
  )
}
