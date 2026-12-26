'use client'

import { FormEvent, useState } from 'react'
import type { SalesRow } from '@/lib/workspace/types'

const SAMPLE_CSV = `item,quantity,revenue,date
Weekend cinnamon rolls,12,48.00,2026-12-20`

export function WorkspaceSalesImport({ rows, canImport }: { rows: SalesRow[]; canImport: boolean }) {
  const [sales, setSales] = useState(rows)
  const [csv, setCsv] = useState(SAMPLE_CSV)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    const response = await fetch('/api/workspace/sales', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ csv }),
    })
    const payload = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(payload.error || 'Could not import sales.')
      return
    }
    setSales((current) => [...payload.sales, ...current])
  }

  return (
    <div>
      {canImport ? (
        <form onSubmit={onSubmit}>
          <label>CSV with item, quantity, revenue, date<textarea value={csv} onChange={(event) => setCsv(event.target.value)} rows={5} /></label>
          {error ? <p className="error">{error}</p> : null}
          <button type="submit" disabled={pending}>{pending ? 'Importing…' : 'Import sales CSV'}</button>
        </form>
      ) : (
        <p className="muted">Your role can view imported sales. Owners and managers import CSV rows.</p>
      )}
      <ul>
        {sales.map((row) => (
          <li key={row.id}>{row.soldOn} · {row.itemName} · {row.quantity} · ${(row.revenueCents / 100).toFixed(2)}</li>
        ))}
      </ul>
    </div>
  )
}
