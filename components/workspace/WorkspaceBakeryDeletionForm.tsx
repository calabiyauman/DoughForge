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
    window.location.href = '/workspace'
  }

  if (!canDelete) {
    return <p className="muted">Only the bakery owner can delete this bakery. Managers can export a backup.</p>
  }

  return (
    <form onSubmit={onSubmit}>
      <h2>Delete this bakery</h2>
      <p>
        Deletion removes this bakery’s local catalog, requests, waitlists, invoices, kitchen records, site settings, memberships, and analytics.
        Better Auth sign-in accounts stay. Type the shop slug <strong>{bakerySlug}</strong> to confirm.
      </p>
      <label>
        Shop slug confirmation
        <input
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          autoComplete="off"
          required
        />
      </label>
      {error ? <p className="error">{error}</p> : null}
      <button type="submit" disabled={pending || confirm.trim() !== bakerySlug}>
        {pending ? 'Deleting…' : 'Delete bakery records'}
      </button>
    </form>
  )
}
