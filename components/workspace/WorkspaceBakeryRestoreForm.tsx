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
      if (payload.accessNotEnded?.length) {
        setSuccess(`Bakery records were restored. ${payload.accessNotEnded.join(' and ')} didn’t confirm that DoughForge’s access has ended, so remove DoughForge in that account too. Refresh this page to see the restored records.`)
        return
      }
      setSuccess('Your bakery’s records were restored.')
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
      <p>
        This replaces your bakery’s records with the ones in a backup you downloaded here. Check it first: nothing changes until you confirm.
        Connected accounts are disconnected, and everyone’s assistant chats for this bakery are deleted.
      </p>
      <form onSubmit={onPreview}>
        <label htmlFor="bakery-restore-file">
          Backup file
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
          {pending ? 'Checking…' : 'Check this backup'}
        </button>
      </form>
      {preview ? (
        <div>
          <p>
            This would restore {preview.bakeryName}: {preview.counts.catalog} products,
            {' '}
            {preview.counts.requests} requests, {preview.counts.invoices} invoices,
            {' '}
            {preview.counts.recipes} recipes and {preview.counts.analyticsEvents} activity records.
          </p>
          <p className="muted">
            Photos kept: {preview.photosKept}. Photos that would be lost because they aren’t in the backup: {preview.photosSkippedWithoutBytes}.
            {preview.secretsIgnored.length > 0 ? ` Left out for safety: ${preview.secretsIgnored.join(', ')}.` : ''}
          </p>
        </div>
      ) : null}
      {canRestore ? (preview &&
        <form onSubmit={onRestore}>
          <label htmlFor="bakery-restore-confirm">
            Type {bakerySlug} to confirm
            <input
              id="bakery-restore-confirm"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              autoComplete="off"
              required
            />
          </label>
          <button type="submit" className="danger" disabled={pending || !exportJson || confirm.trim() !== bakerySlug || !preview}>
            {pending ? 'Restoring…' : 'Restore this bakery'}
          </button>
        </form>
      ) : (
        <p className="muted">You can check a backup. Only the bakery owner can restore it.</p>
      )}
    </div>
  )
}
