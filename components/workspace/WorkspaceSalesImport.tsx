'use client'

import { useRouter } from 'next/navigation'
import { FormEvent, useRef, useState } from 'react'
import { useWorkspaceBackend } from '@/components/workspace/backend'
import { useSave } from '@/components/workspace/useSave'
import { formatCents } from '@/lib/workspace/sales'
import { EXCEL_MESSAGE, MAX_SALES_FILE_BYTES, SALES_FIELDS, type DateOrder, type SalesField, type SalesFileOptions, type SalesMapping } from '@/lib/workspace/salesCsv'
import type { SalesImportPreview } from '@/lib/workspace/salesImport'
import {
  earlierImports, LEAVE_OUT, locationNames, NO_LOCATION_NAME, REMOVED_LOCATION_NAME, salePlace, type EarlierImport, type SalesPlace,
} from '@/lib/workspace/salesLocations'
import { dateSpan } from '@/lib/workspace/salesReport'
import type { Location, SalesRow } from '@/lib/workspace/types'

const SHOWN = 25
type Choices = SalesFileOptions & { includeSuspected?: boolean; locationId?: string; locationNames?: Array<{ name: string; locationId: string }> }

function fieldLabel(field: SalesField): string {
  switch (field) {
    case 'item': return 'Item name'
    case 'quantity': return 'Quantity'
    case 'revenue': return 'Sales amount'
    case 'date': return 'Date'
    case 'transaction': return 'Transaction or order ID (optional)'
    case 'line': return 'Line ID (optional)'
    case 'eventType': return 'Sale or refund type (optional)'
    case 'rowType': return 'Row type, such as item, group or modifier (optional)'
    case 'modifier': return 'Modifier or add-on name (optional)'
    case 'location': return 'Location (optional)'
    default: {
      const exhaustive: never = field
      return exhaustive
    }
  }
}

function dateOrderLabel(order: DateOrder): string {
  switch (order) {
    case 'mdy': return 'Month, day, year (12/05 is December 5)'
    case 'dmy': return 'Day, month, year (12/05 is 12 May)'
    case 'ymd': return 'Year, month, day'
    default: {
      const exhaustive: never = order
      return exhaustive
    }
  }
}

function plural(count: number, noun: string): string {
  return `${count.toLocaleString()} ${noun}${count === 1 ? '' : 's'}`
}

async function readFile(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  return new TextDecoder(bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : 'utf-8').decode(bytes)
}

export function WorkspaceSalesImport({ rows: sales, locations, timezone, canImport, sample }: {
  rows: SalesRow[]; locations: Location[]; timezone: string; canImport: boolean; sample?: string
}) {
  const router = useRouter()
  const { request: call, refresh = router.refresh } = useWorkspaceBackend()
  const [csv, setCsv] = useState('')
  const [choices, setChoices] = useState<Choices>({})
  const [preview, setPreview] = useState<SalesImportPreview | null>(null)
  const [period, setPeriod] = useState({ start: '', end: '' })
  const [counted, setCounted] = useState<string[]>([])
  const [kept, setKept] = useState<number[]>([])
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState<'checking' | 'importing' | null>(null)
  const latest = useRef(0)

  function reset(nextCsv: string) {
    latest.current += 1
    setCsv(nextCsv)
    setChoices({})
    setPreview(null)
    setPeriod({ start: '', end: '' })
    setCounted([])
    setKept([])
    setError('')
    setStatus('')
    setBusy(null)
  }

  async function check(nextCsv: string, nextChoices: Choices, message = '') {
    const request = ++latest.current
    setChoices(nextChoices)
    setBusy('checking')
    setError(message)
    try {
      const response = await call('/api/workspace/sales/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csv: nextCsv, ...nextChoices }),
      })
      const payload = await response.json()
      if (request !== latest.current) return
      if (response.ok) setPreview(payload.preview)
      else setError(payload.error || 'Couldn’t check this file.')
    } catch {
      if (request === latest.current) setError('Couldn’t check this file. Nothing was imported.')
    } finally {
      if (request === latest.current) setBusy(null)
    }
  }

  async function chooseFile(file: File | undefined) {
    if (!file) return
    if (/\.xls[xmb]?$/i.test(file.name)) {
      reset('')
      setError(EXCEL_MESSAGE)
      return
    }
    if (file.size > MAX_SALES_FILE_BYTES) {
      reset('')
      setError('This file is larger than 3 MB. Export a shorter date range.')
      return
    }
    const text = await readFile(file)
    reset(text)
    await check(text, {})
  }

  async function onImport(event: FormEvent) {
    event.preventDefault()
    if (!preview?.ready || !preview.toImport.count || busy) return
    const request = ++latest.current
    setBusy('importing')
    setError('')
    try {
      const response = await call('/api/workspace/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csv, ...choices, confirm: preview.confirm }),
      })
      const payload = await response.json()
      if (request !== latest.current) return
      if (response.status === 409) return await check(csv, choices, payload.error)
      if (!response.ok) return setError(payload.error || 'Couldn’t import these sales.')
      reset('')
      refresh()
      setStatus(`${plural(payload.imported, 'sales row')} imported.${payload.skipped ? ` Skipped ${plural(payload.skipped, 'row')} already saved.` : ''}`)
    } catch {
      if (request === latest.current) setError('Couldn’t confirm the import. Check the file again: rows already saved will show as duplicates.')
    } finally {
      if (request === latest.current) setBusy(null)
    }
  }

  function map(field: SalesField, value: string) {
    if (!preview) return
    const index = value === '' ? null : Number(value)
    // Picking a column that is in use moves it, because each column has one job.
    const mapping = Object.fromEntries(SALES_FIELDS.map((entry) => [
      entry, entry === field ? index : preview.mapping[entry] === index ? null : preview.mapping[entry],
    ])) as SalesMapping
    // Different columns can mean different kinds of row, so ask about those again.
    setKept([])
    void check(csv, {
      ...choices, mapping, countRows: undefined, skipRows: undefined,
      ...(field === 'location' && { locationId: undefined, locationNames: undefined }),
    })
  }

  function toggle<T>(list: T[], entry: T): T[] {
    return list.includes(entry) ? list.filter((other) => other !== entry) : [...list, entry]
  }

  return (
    <div>
      {status ? <p role="status" className="ok">{status}</p> : null}
      {canImport ? (
        <form onSubmit={onImport} aria-busy={busy !== null}>
          <label className="file">Sales file (CSV, up to 3 MB and 10,000 rows)
            <input type="file" accept=".csv,text/csv,.xlsx,.xls" disabled={busy === 'importing'} onChange={(event) => {
              void chooseFile(event.target.files?.[0])
              event.target.value = ''
            }} />
          </label>
          <p className="muted">Customer, staff and payment columns are never saved.</p>
          {sample ? (
            <button type="button" className="secondary" disabled={busy !== null} onClick={() => { reset(sample); void check(sample, {}) }}>Try a sample file</button>
          ) : null}
          <details>
            <summary>Using Toast? Start here</summary>
            <ol>
              <li>In Toast, open Reports, Menus, then Product mix.</li>
              <li>Choose the dates. Download one day at a time to see daily sales here. A longer range stays one total.</li>
              <li>Download it as CSV, not Excel.</li>
              <li>Choose the file here and enter the same dates. Import each period once.</li>
              <li>Check that the file total matches Toast before you import.</li>
            </ol>
            <p className="muted">We haven’t tested this with a real Toast file yet, so you may need to match the columns yourself. Toast moves a refund back to the day of the original sale, so an older day can change after you import it.</p>
          </details>
          <details>
            <summary>Or paste CSV text</summary>
            <label>CSV text
              <textarea value={csv} rows={5} disabled={busy === 'importing'} placeholder="item,quantity,revenue,date" onChange={(event) => reset(event.target.value)} />
            </label>
            <button type="button" className="secondary" disabled={!csv.trim() || busy !== null} onClick={() => void check(csv, {})}>Check these sales</button>
          </details>
          {busy === 'checking' ? <p role="status">Checking this file…</p> : null}
          {error ? <p role="alert" className="error">{error}</p> : null}
          {preview ? <>
            <h3>Match your columns</h3>
            <div className="row">
              {SALES_FIELDS.map((field) => (
                <label key={field}>{fieldLabel(field)}
                  <select value={preview.mapping[field] ?? ''} disabled={busy !== null} onChange={(event) => map(field, event.target.value)}>
                    <option value="">{field === 'date' ? 'No date column' : 'Not in this file'}</option>
                    {preview.columns.filter((column) => !column.personal).map((column) => (
                      <option key={column.index} value={column.index}>{column.name}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            {preview.mapping.date === null ? (
              <fieldset className="card">
                <legend>Which dates does this file cover?</legend>
                <div className="row">
                  <label>First day<input type="date" value={period.start} onChange={(event) => setPeriod({ start: event.target.value, end: period.end || event.target.value })} /></label>
                  <label>Last day<input type="date" value={period.end} onChange={(event) => setPeriod({ ...period, end: event.target.value })} /></label>
                </div>
                <p className="muted">Totals for several days stay together. They won’t be split into daily sales.</p>
                <button type="button" className="secondary" disabled={busy !== null || !period.start || !period.end} onClick={() => { setKept([]); void check(csv, { ...choices, mapping: preview.mapping, period, skipRows: undefined }) }}>Use these dates</button>
              </fieldset>
            ) : null}
            {preview.dateOrder.options.length > 1 ? (
              <label>How are the dates written?
                <select value={preview.dateOrder.selected ?? ''} disabled={busy !== null} onChange={(event) => void check(csv, { ...choices, dateOrder: event.target.value as DateOrder })}>
                  <option value="" disabled>Choose one</option>
                  {preview.dateOrder.options.map((order) => <option key={order} value={order}>{dateOrderLabel(order)}</option>)}
                </select>
              </label>
            ) : null}
            {preview.missing.some((field) => field !== 'date') ? (
              <p role="status">Choose a column for: {preview.missing.filter((field) => field !== 'date').map((field) => fieldLabel(field).toLowerCase()).join(', ')}.</p>
            ) : null}
            {preview.rowGroups.groups.length > 1 ? (
              <fieldset className="card">
                <legend>Which rows should count as sales?</legend>
                <p className="muted">This file has more than one kind of row. A group row usually repeats its items, and an item’s amount may already include its modifiers. Choose the rows that add up to your total in the report.</p>
                {preview.rowGroups.groups.map((group) => (
                  <label key={group.label}>
                    <input type="checkbox" checked={counted.includes(group.label)} disabled={busy !== null} onChange={() => setCounted(toggle(counted, group.label))} />
                    {' '}{group.label}: {plural(group.rows, 'row')}, {group.quantity.toLocaleString()} sold, {formatCents(group.revenueCents)}
                  </label>
                ))}
                <button type="button" className="secondary" disabled={busy !== null || !counted.length} onClick={() => { setKept([]); void check(csv, { ...choices, countRows: counted, skipRows: undefined }) }}>Count these rows</button>
              </fieldset>
            ) : null}
            {preview.possibleTotals.rows.length ? (
              <fieldset className="card">
                <legend>Are these rows totals?</legend>
                <p className="muted">Each one is named like a total or adds up to the rows under it. Counting a total as well as its items would double your sales. Untick any that are real products.</p>
                {preview.possibleTotals.rows.map((row) => (
                  <label key={row.row}>
                    <input type="checkbox" checked={!kept.includes(row.row)} disabled={busy !== null} onChange={() => setKept(toggle(kept, row.row))} />
                    {' '}Row {row.row}: {row.itemName}, {row.quantity.toLocaleString()} sold, {formatCents(row.revenueCents)}
                  </label>
                ))}
                <button type="button" className="secondary" disabled={busy !== null} onClick={() => void check(csv, { ...choices, skipRows: preview.possibleTotals.rows.map(({ row }) => row).filter((row) => !kept.includes(row)) })}>Leave out ticked rows</button>
              </fieldset>
            ) : null}
            {preview.location.choices.length ? <LocationChoice preview={preview} busy={busy !== null} onChoose={(choice) => void check(csv, { ...choices, ...choice })} /> : null}
            {preview.ready ? <PreviewResult preview={preview} /> : null}
            {preview.ready && preview.suspected.count > 0 ? (
              <label>
                <input type="checkbox" checked={preview.suspected.included} disabled={busy !== null} onChange={(event) => void check(csv, { ...choices, includeSuspected: event.target.checked })} />
                {' '}Import {plural(preview.suspected.count, 'possible duplicate')} too. Choose this only for separate sales.
              </label>
            ) : null}
            <button type="submit" disabled={busy !== null || !preview.ready || !preview.toImport.count}>
              {busy === 'importing' ? 'Importing…' : preview.ready && preview.toImport.count
                ? `Import ${plural(preview.toImport.count, 'row')} · ${formatCents(preview.toImport.revenueCents)}`
                : preview.ready ? 'Nothing new to import' : 'Finish the choices above to continue'}
            </button>
          </> : null}
        </form>
      ) : (
        <p className="muted">Owners and managers import sales.</p>
      )}
      {canImport ? <EarlierImports imports={earlierImports(sales, locations)} locations={locationNames(locations)} timezone={timezone} /> : null}
      {sales.length ? (
        <details className="quiet">
          <summary>Sales already here ({sales.length.toLocaleString()})</summary>
          <ul>
            {sales.slice(0, SHOWN).map((row) => (
              <li key={row.id}>{row.periodStart ? `${row.periodStart} to ` : ''}{row.soldOn} · {row.itemName} · {row.quantity} · {formatCents(row.revenueCents)}{locations.length > 1 ? ` · ${placeName(row, locations)}` : ''}</li>
            ))}
          </ul>
          {sales.length > SHOWN ? <p className="muted">Showing {SHOWN} of {sales.length.toLocaleString()} sales rows.</p> : null}
        </details>
      ) : null}
    </div>
  )
}

function placeName(row: SalesRow, locations: Location[]): string {
  const place = salePlace(row, locations)
  return locationNames(locations).find(({ id }) => id === place)?.name ?? (row.locationId ? REMOVED_LOCATION_NAME : NO_LOCATION_NAME)
}

// Only for a bakery with more than one location. With one, there is nothing to ask.
function LocationChoice({ preview, busy, onChoose }: {
  preview: SalesImportPreview; busy: boolean; onChoose: (choice: Pick<Choices, 'locationId' | 'locationNames'>) => void
}) {
  const { choices, names, selected } = preview.location
  if (!names.length) {
    return (
      <label>Which location is this file for?
        <select value={selected} disabled={busy} onChange={(event) => onChoose({ locationId: event.target.value })}>
          <option value="" disabled>Choose one</option>
          {choices.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
    )
  }
  return (
    <fieldset className="card">
      <legend>Which location is each one?</legend>
      <p className="muted">These names come from the file’s Location column. If that column is something else, choose “Not in this file” for Location above.</p>
      {names.map(({ name, rows, locationId }) => (
        <label key={name}>{name || 'No location on the row'} ({plural(rows, 'row')})
          <select value={locationId} disabled={busy} onChange={(event) => onChoose({
            locationNames: names.map((entry) => ({ name: entry.name, locationId: entry.name === name ? event.target.value : entry.locationId })).filter((entry) => entry.locationId),
          })}>
            <option value="" disabled>Choose one</option>
            {choices.map((choice) => <option key={choice.id} value={choice.id}>{choice.name}</option>)}
            <option value={LEAVE_OUT}>Leave these rows out</option>
          </select>
        </label>
      ))}
    </fieldset>
  )
}

function EarlierImports({ imports, locations, timezone }: { imports: EarlierImport[]; locations: SalesPlace[]; timezone: string }) {
  const { save, pending, error } = useSave()
  const [saved, setSaved] = useState('')
  if (!imports.length) return null
  const missing = imports.some(({ placeNames }) => placeNames.includes(NO_LOCATION_NAME))

  async function choose(importedAt: string, locationId: string) {
    setSaved('')
    if (await save('PATCH', '/api/workspace/sales', { importedAt, locationId })) setSaved('Location saved.')
  }

  // Messages stay outside, because the list closes once every import has a location.
  return (
    <>
      {error ? <p role="alert" className="error">{error}</p> : null}
      {saved ? <p role="status" className="ok">{saved}</p> : null}
      <details className="quiet" open={missing || undefined}>
        <summary>Earlier imports ({imports.length.toLocaleString()})</summary>
        {missing ? <p>Some sales have no location recorded. Set it for each import you know.</p> : null}
        <ul className="rows">
          {imports.map(({ importedAt, rows, revenueCents, from, to, place, placeNames, fixed }) => (
            <li key={importedAt}>
              <p>
                <strong>{dateSpan(from, to)}</strong> · {plural(rows, 'row')} · {formatCents(revenueCents)}
                {' · '}imported {new Date(importedAt).toLocaleString('en-US', { timeZone: timezone, dateStyle: 'medium', timeStyle: 'short' })}
              </p>
              {fixed ? <p>{placeNames.join(' and ')}. {fixed}</p> : (
                <label>Location
                  <select value={place} disabled={pending} onChange={(event) => void choose(importedAt, event.target.value)}>
                    {place ? null : <option value="" disabled>{placeNames[0]}</option>}
                    {locations.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                  </select>
                </label>
              )}
            </li>
          ))}
        </ul>
      </details>
    </>
  )
}

function PreviewResult({ preview }: { preview: SalesImportPreview }) {
  return (
    <div>
      <h3>Check before importing</h3>
      <ul>
        <li>Readable rows: {preview.accepted.toLocaleString()} of {preview.totalRows.toLocaleString()}{preview.refunds ? `, including ${plural(preview.refunds, 'refund')}` : ''}</li>
        {preview.dates ? <li>Dates: {preview.dates.from} to {preview.dates.to}</li> : null}
        <li>File total: {preview.totals.quantity.toLocaleString()} items · {formatCents(preview.totals.revenueCents)}</li>
        {preview.location.choices.length ? preview.byLocation.map(({ name, count, quantity, revenueCents }) => (
          <li key={name}>New for {name}: {plural(count, 'row')} · {quantity.toLocaleString()} items · {formatCents(revenueCents)}</li>
        )) : null}
        {preview.duplicates ? <li>Already saved, will be skipped: {plural(preview.duplicates, 'row')}</li> : null}
        {preview.suspected.count ? <li>Possible duplicates of another import, {preview.suspected.included ? 'will be imported' : 'will be skipped'}: {plural(preview.suspected.count, 'row')}</li> : null}
        {preview.rejected.count ? <li>Left out: {plural(preview.rejected.count, 'row')}</li> : null}
      </ul>
      {preview.notes.map((note) => <p key={note}>{note}</p>)}
      {preview.rejected.count ? (
        <details>
          <summary>Rows left out, and why</summary>
          <ul>{preview.rejected.rows.map(({ row, reason }) => <li key={row}>Row {row}: {reason}</li>)}</ul>
          {preview.rejected.count > preview.rejected.rows.length ? <p className="muted">Showing the first {preview.rejected.rows.length}.</p> : null}
        </details>
      ) : null}
      {preview.suspected.count ? (
        <details>
          <summary>Possible duplicates</summary>
          <SaleList sales={preview.suspected.rows} />
          {preview.suspected.count > preview.suspected.rows.length ? <p className="muted">Showing the first {preview.suspected.rows.length}.</p> : null}
        </details>
      ) : null}
      {preview.sample.length ? <>
        <h4>First rows to import</h4>
        <SaleList sales={preview.sample} />
      </> : null}
    </div>
  )
}

function SaleList({ sales }: { sales: SalesImportPreview['sample'] }) {
  return <ul>{sales.map((sale) => (
    <li key={sale.row}>{sale.soldOn} · {sale.itemName} · {sale.quantity} · {formatCents(sale.revenueCents)}</li>
  ))}</ul>
}
