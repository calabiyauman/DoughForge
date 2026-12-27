'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import type { EarlyAccessInput } from '@/lib/earlyAccess/types'
import styles from './early-access-list.module.css'

export type EarlyAccessRow = EarlyAccessInput & { requested: string; deletedAfter: string }

export function EarlyAccessList({ rows }: { rows: EarlyAccessRow[] }) {
  const router = useRouter()
  const [choosing, setChoosing] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')

  async function remove(email: string) {
    setBusy(true)
    setStatus('')
    try {
      const response = await fetch('/api/admin/early-access', {
        method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }),
      })
      // Signed out, or no longer a site owner. The answer is plain text then.
      if (response.status === 404) {
        setStatus('You’re signed out. Nothing was deleted. Sign in and try again.')
        return
      }
      const payload = await response.json()
      if (!response.ok) setStatus(payload.error || 'The request wasn’t deleted.')
      else {
        setStatus(payload.deleted ? `Deleted ${email}.` : `${email} was already gone.`)
        router.refresh()
      }
    } catch {
      setStatus('Couldn’t check whether that was deleted. Reload the page to see.')
    } finally {
      setChoosing('')
      setBusy(false)
    }
  }

  return (
    <>
      <p role="status">{status}</p>
      {rows.length === 0 ? <p>No requests yet.</p> : (
        <ul className={styles.list}>
          {rows.map((row) => (
            <li key={row.email} className="card">
              <h2>{row.bakeryName}</h2>
              <p><strong>{row.name}</strong> · {row.email}</p>
              <dl>
                <div><dt>Locations</dt><dd>{row.locations}</dd></div>
                <div><dt>Point of sale</dt><dd>{row.pointOfSale}</dd></div>
                <div><dt>Marketing updates</dt><dd>{row.marketingOptIn ? 'Yes' : 'No'}</dd></div>
                <div><dt>Requested</dt><dd>{row.requested}</dd></div>
                <div><dt>Deleted after</dt><dd>{row.deletedAfter}</dd></div>
              </dl>
              {row.help ? <p>Wants help with: {row.help}</p> : null}
              {choosing === row.email ? (
                <div className={styles.buttons}>
                  <button type="button" disabled={busy} onClick={() => void remove(row.email)}>Delete {row.email}</button>
                  <button type="button" className="secondary" disabled={busy} onClick={() => setChoosing('')}>Keep it</button>
                </div>
              ) : (
                <div className={styles.buttons}>
                  <button type="button" className="secondary" disabled={busy} aria-label={`Delete the request from ${row.email}`} onClick={() => setChoosing(row.email)}>Delete…</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
