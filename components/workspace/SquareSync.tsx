'use client'

import { FormEvent, useEffect, useRef, useState } from 'react'
import type { LeftOut, SquareLocationOption, SquareSyncPreview } from '@/lib/connections/squareSync'
import type { ConnectionView } from '@/lib/connections/service'
import { formatCents } from '@/lib/workspace/sales'
import type { LocationName } from './SquareConnection'
import { squareRequest } from './squareRequest'

function plural(count: number, noun: string): string {
  return `${count.toLocaleString('en-US')} ${noun}${count === 1 ? '' : 's'}`
}

function addDays(day: string, days: number): string {
  return new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10)
}

function leftOutLines({ giftCards, otherCurrency, unnamed }: LeftOut): string[] {
  return [
    giftCards && plural(giftCards, 'gift card line'),
    otherCurrency && `${plural(otherCurrency, 'line')} not in US dollars`,
    unnamed && `${plural(unnamed, 'line')} with no item name, or a very long one`,
  ].filter((line): line is string => !!line)
}

export function SquareSync({ bakeryId, locations, today, lastSync }: { bakeryId: string; locations: LocationName[]; today: string; lastSync: ConnectionView['lastSync'] }) {
  const [options, setOptions] = useState<SquareLocationOption[] | null>(null)
  // Ends yesterday, because today's sales are still coming in.
  const [period, setPeriod] = useState({ from: addDays(today, -7), to: addDays(today, -1) })
  const [preview, setPreview] = useState<SquareSyncPreview | null>(null)
  const [acceptOverlap, setAcceptOverlap] = useState(false)
  const [busy, setBusy] = useState<'loading' | 'checking' | 'importing' | null>('loading')
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [last, setLast] = useState(lastSync)
  const loaded = useRef(false)

  async function load() {
    setBusy('loading')
    setError('')
    const { ok, data } = await squareRequest({ action: 'locations', bakeryId })
    if (ok) {
      const found = data.locations as SquareLocationOption[]
      const usable = found.filter(({ problem }) => !problem)
      // With one of each there is nothing to choose.
      setOptions(usable.length === 1 && locations.length === 1 ? found.map(option => option.problem ? option : { ...option, locationId: locations[0].id }) : found)
    } else setError(data.error ?? 'We couldn’t load your Square locations.')
    setBusy(null)
  }

  useEffect(() => {
    if (loaded.current) return
    loaded.current = true
    void load()
  })

  const chosen = (options ?? []).filter(({ locationId, problem }) => locationId && !problem).map(({ externalId, locationId }) => ({ externalId, locationId }))

  // Any change makes the last check out of date.
  function edit(change: () => void) {
    change()
    setPreview(null)
    setAcceptOverlap(false)
    setStatus('')
  }

  async function check(message = '') {
    setBusy('checking')
    setError(message)
    setStatus('')
    setAcceptOverlap(false)
    const { ok, data } = await squareRequest({ action: 'preview', bakeryId, ...period, locations: chosen })
    setPreview(ok ? data.preview as SquareSyncPreview : null)
    if (!ok) setError(data.error ?? 'We couldn’t check these sales.')
    setBusy(null)
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (!preview) return check()
    setBusy('importing')
    setError('')
    const { ok, data } = await squareRequest({ action: 'import', bakeryId, ...period, locations: chosen, acceptOverlap, confirm: preview.confirm })
    if (!ok && data.code === 'sales_preview_changed') return check(data.error)
    if (ok) {
      const { added, skipped } = data as unknown as { added: number; skipped: number }
      setStatus(`${plural(added, 'sale')} imported.${skipped ? ` ${plural(skipped, 'sale')} already saved, so skipped.` : ''}`)
      setLast({ at: new Date().toISOString(), ...period, added })
      setPreview(null)
    } else setError(data.error ?? 'We couldn’t import these sales.')
    setBusy(null)
  }

  return (
    <div>
      <h3>Sync sales</h3>
      <p className="muted">{last ? `Last sync covered ${last.from} to ${last.to} and added ${plural(last.added, 'sale')}.` : 'No sales synced yet.'} Syncing only happens when you ask for it.</p>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <p className="ok" role="status">{status}</p>
      {!options ? (
        busy ? <p>Loading your Square locations…</p> : <button type="button" className="secondary" onClick={() => void load()}>Try again</button>
      ) : (
        <form onSubmit={onSubmit}>
          <fieldset className="card">
            <legend>Which DoughForge location is each one?</legend>
            {options.length ? null : <p>This Square account has no locations.</p>}
            {options.map((option) => (
              <label key={option.externalId}>{option.name}{option.problem ? ': ' : ''}
                {option.problem ? <span className="muted">{option.problem}</span> : (
                  <select
                    value={option.locationId} disabled={busy !== null}
                    onChange={(event) => edit(() => setOptions(options.map(entry => entry === option ? { ...entry, locationId: event.target.value } : entry)))}
                  >
                    <option value="">Don’t import</option>
                    {locations.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                  </select>
                )}
              </label>
            ))}
            <p className="muted">Each sale is saved with the location you choose here. Reports can then show each location on its own.</p>
          </fieldset>
          <div className="row">
            <label>First day<input type="date" required max={today} value={period.from} disabled={busy !== null} onChange={(event) => edit(() => setPeriod({ ...period, from: event.target.value }))} /></label>
            <label>Last day<input type="date" required max={today} value={period.to} disabled={busy !== null} onChange={(event) => edit(() => setPeriod({ ...period, to: event.target.value }))} /></label>
          </div>
          <p className="muted">Up to 31 days at a time. A sale counts on the calendar day it was completed at that Square location, so sales after midnight fall on the next day. A refund counts on the day it was made, even if the sale was earlier.</p>
          {period.to >= addDays(today, -3) ? (
            <p className="muted">Sales made while a register was offline can take up to 72 hours to reach Square. Sync these days again after {addDays(period.to, 3)} to pick them up. Sales you already saved won’t be counted twice.</p>
          ) : null}
          {preview ? <Result preview={preview} /> : null}
          {preview?.overlap && preview.toImport.count ? (
            <label className="agree">
              <input type="checkbox" checked={acceptOverlap} disabled={busy !== null} onChange={(event) => setAcceptOverlap(event.target.checked)} />
              <span>These are different sales. Import them too.</span>
            </label>
          ) : null}
          <button type="submit" disabled={busy !== null || !chosen.length || (!!preview && (!preview.toImport.count || (!!preview.overlap && !acceptOverlap)))}>
            {busy === 'checking' ? 'Checking Square…' : busy === 'importing' ? 'Importing…'
              : !preview ? 'Sync now: check sales first'
                : preview.toImport.count ? `Import ${plural(preview.toImport.count, 'sale')} · ${formatCents(preview.toImport.revenueCents)}` : 'Nothing new to import'}
          </button>
        </form>
      )}
    </div>
  )
}

function Result({ preview }: { preview: SquareSyncPreview }) {
  const leftOut = leftOutLines(preview.leftOut)
  const { sales: customSales, refunds: customRefunds } = preview.customAmounts
  const { refundsWithoutDetails } = preview.leftOut
  return (
    <div>
      <h4>Check before importing</h4>
      <ul>
        {preview.locations.map(({ name, lines, revenueCents }) => <li key={name}>{name}: {plural(lines, 'sale')} · {formatCents(revenueCents)}</li>)}
        {preview.refunds ? <li>Includes {plural(preview.refunds, 'refunded line')}</li> : null}
        {customSales.count ? <li>Includes {plural(customSales.count, 'custom amount')} with no item · {formatCents(customSales.revenueCents)}</li> : null}
        {customRefunds.count ? <li>Includes {plural(customRefunds.count, 'custom amount refund')} with no item · {formatCents(customRefunds.revenueCents)}. Totals go down, but no product’s sales do.</li> : null}
        {preview.duplicates ? <li>Already saved, will be skipped: {plural(preview.duplicates, 'sale')}</li> : null}
        {leftOut.length ? <li>Left out: {leftOut.join(', ')}</li> : null}
      </ul>
      {refundsWithoutDetails ? (
        <p><strong>{plural(refundsWithoutDetails, 'refund')} can’t be imported.</strong> Square didn’t list what was returned, so your totals here will be higher than in Square.</p>
      ) : null}
      {preview.overlap ? (
        <p><strong>You may be about to count sales twice.</strong> These days already have {plural(preview.overlap, 'sales row')} from a file or another import. We can only match them when the file has Square’s own order and line IDs.</p>
      ) : null}
      {preview.sample.length ? <>
        <h4>First sales to import</h4>
        <ul>{preview.sample.map(({ row, soldOn, itemName, quantity, revenueCents }) => <li key={row}>{soldOn} · {itemName} · {quantity} · {formatCents(revenueCents)}</li>)}</ul>
      </> : null}
    </div>
  )
}
