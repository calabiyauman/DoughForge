'use client'

import { useState, type FormEvent } from 'react'
import type { AdminActionName } from '@/lib/admin/audit'
import styles from './admin.module.css'
import { useAdminAction } from './useAdminAction'

// For changes to who can get in. The server asks for the same reason and password.
export function ConfirmAction({ action, target, label, warning }: { action: AdminActionName; target: string; label: string; warning: string }) {
  const [open, setOpen] = useState(false)
  const { run, busy, error, message } = useAdminAction()

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const done = await run({ action, target, reason: String(form.get('reason')), password: String(form.get('password')) })
    if (done) setOpen(false)
  }

  if (!open) {
    return (
      <>
        <button type="button" className="secondary" onClick={() => setOpen(true)}>{label}…</button>
        <span role="status">{message}</span>
      </>
    )
  }
  return (
    <form className={styles.form} onSubmit={submit}>
      <p>{warning}</p>
      <label>Reason, for the admin log<input name="reason" required minLength={3} maxLength={500} autoComplete="off" autoFocus /></label>
      <label>Your password<input name="password" type="password" required maxLength={128} autoComplete="current-password" /></label>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <div className={styles.buttons}>
        <button type="submit" disabled={busy}>{busy ? 'Working…' : label}</button>
        <button type="button" className="secondary" disabled={busy} onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  )
}
