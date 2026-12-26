'use client'

import { FormEvent, useState } from 'react'
import type { BakeryRestorePreview } from '@/lib/workspace/types'

export function WorkspaceBakeryRestoreForm({
  bakerySlug,
  canPreview,
  canRestore,
}: {
  bakerySlug: string
  canPreview: boolean
  canRestore: boolean
}) {
  const [exportJson, setExportJson] = useState('')
  const [confirm, setConfirm] = useState('')
  const [preview, setPreview] = useState<BakeryRestorePreview | null>(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [pending, setPending] = useState(false)

  async function readFile(file: File | undefined) {
    if (!file) return
    setError('')
    setSuccess('')
    setPreview(null)
    setExportJson(await file.text())
  }

  function parseExport() {
    try {
      return JSON.parse(exportJson) as unknown
    } catch {
      throw new Error('The selected file is not valid JSON.')
    }
  }

  async function onPreview(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    setSuccess('')
    try {
      const response = await fetch('/api/workspace/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dryRun: true, export: parseExport() }),
      })
      const payload = await response.json()
      if (!response.ok) {
        setPreview(null)
        setError(payload.error || 'Could not preview this backup.')
        return
      }
      setPreview(payload as BakeryRestorePreview)
    } catch (caught) {
      setPreview(null)
      setError(caught instanceof Error ? caught.message : 'Could not preview this backup.')
    } finally {
      setPending(false)
    }
  }

  async function onRestore(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    setSuccess('')
    try {
      const response = await fetch('/api/workspace/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dryRun: false, confirm, export: parseExport() }),
      })
      const payload = await response.json()
      if (!response.ok) {
        setError(payload.error || 'Could not restore this bakery.')
        return
      }
      setSuccess('Bakery records were restored from the local export. Photo bytes stay only when they were still stored.')
      window.location.reload()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not restore this bakery.')
    } finally {
      setPending(false)
    }
  }

  if (!canPreview) {
    return <p className="muted">Only owners and managers can preview a bakery restore.</p>
  }

  return (
    <div className="card">
      <h2>Restore from bakery export</h2>
      <p>
        Preview a local privacy export, then restore it into this same bakery. Restore never writes into another bakery
        and never imports secrets. Type the shop slug <strong>{bakerySlug}</strong> to confirm a restore.
      </p>
      <form onSubmit={onPreview}>
        <label htmlFor="bakery-restore-file">
          Bakery export JSON
          <input
            id="bakery-restore-file"
            type="file"
            accept="application/json,.json"
            onChange={(event) => {
              void readFile(event.target.files?.[0])
            }}
          />
        </label>
        {error ? <p className="error" role="alert">{error}</p> : null}
        {success ? <p className="ok" role="status">{success}</p> : null}
        <button type="submit" disabled={pending || !exportJson}>
          {pending ? 'Checking…' : 'Preview restore'}
        </button>
      </form>
      {preview ? (
        <div>
          <p>
            Would restore {preview.bakeryName} ({preview.slug}): {preview.counts.catalog} catalog items,
            {' '}
            {preview.counts.requests} requests, {preview.counts.invoices} invoices,
            {' '}
            {preview.counts.recipes} recipes, {preview.counts.analyticsEvents} retained analytics events.
          </p>
          <p className="muted">
            Photo bytes kept: {preview.photosKept}. Photos skipped because bytes are not in the export: {preview.photosSkippedWithoutBytes}.
            {preview.secretsIgnored.length > 0 ? ` Ignored secret-like keys: ${preview.secretsIgnored.join(', ')}.` : ' No secret-like keys were imported.'}
          </p>
        </div>
      ) : null}
      {canRestore ? (
        <form onSubmit={onRestore}>
          <label htmlFor="bakery-restore-confirm">
            Shop slug confirmation
            <input
              id="bakery-restore-confirm"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              autoComplete="off"
              required
            />
          </label>
          <button type="submit" disabled={pending || !exportJson || confirm.trim() !== bakerySlug || !preview}>
            {pending ? 'Restoring…' : 'Restore this bakery'}
          </button>
        </form>
      ) : (
        <p className="muted">Only the bakery owner can apply a restore after previewing it.</p>
      )}
    </div>
  )
}
