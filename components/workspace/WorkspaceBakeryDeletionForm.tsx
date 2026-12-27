'use client'

import { FormEvent, useState } from 'react'

export function WorkspaceBakeryDeletionForm({
  bakerySlug,
  canDelete,
}: {
  bakerySlug: string
  canDelete: boolean
}) {
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [accessNotEnded, setAccessNotEnded] = useState<string[]>([])

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    const response = await fetch('/api/workspace/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirm }),
    })
    const payload = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(payload.error || 'Could not delete this bakery.')
      return
    }
    if (payload.accessNotEnded?.length) {
      setAccessNotEnded(payload.accessNotEnded)
      return
    }
    window.location.href = '/workspace'
  }

  if (accessNotEnded.length) {
    return (
      <div role="alert">
        <h2>Bakery deleted</h2>
        <p>We deleted our access keys, but {accessNotEnded.join(' and ')} didn’t confirm that DoughForge’s access has ended. Remove DoughForge in your {accessNotEnded.join(' and ')} account too.</p>
        <p><a href="/workspace">Continue</a></p>
      </div>
    )
  }

  if (!canDelete) {
    return <p className="muted">Only the bakery owner can delete this bakery. Managers can export a backup.</p>
  }

  return (
    <form onSubmit={onSubmit}>
      <h2>Delete everything in this bakery</h2>
      <p>
        This removes its products, orders, invoices, kitchen records, site, staff access, saved assistant chats and connections to outside accounts. It can’t be undone,
        so download a backup first. Your sign-in account stays.
      </p>
      <label>
        Type {bakerySlug} to confirm
        <input
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          autoComplete="off"
          required
        />
      </label>
      {error ? <p className="error">{error}</p> : null}
      <button type="submit" className="danger" disabled={pending || confirm.trim() !== bakerySlug}>
        {pending ? 'Deleting…' : 'Delete this bakery'}
      </button>
    </form>
  )
}
