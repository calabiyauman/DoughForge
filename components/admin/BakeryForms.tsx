'use client'

import type { FormEvent } from 'react'
import styles from './admin.module.css'
import { useAdminAction } from './useAdminAction'

export function BudgetForm({ bakeryId, budgetUsd }: { bakeryId: string; budgetUsd: number | null }) {
  const { run, busy, error, message } = useAdminAction()

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const amount = String(form.get('budget')).trim()
    await run({ action: 'set-bakery-budget', target: bakeryId, budgetUsd: amount === '' ? null : Number(amount), reason: String(form.get('reason')) })
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <label>
        Monthly AI budget in US dollars
        <input name="budget" type="number" inputMode="decimal" min={0} max={10_000} step="0.01" defaultValue={budgetUsd ?? ''} placeholder="Standard budget" />
      </label>
      <label>Reason, for the admin log<input name="reason" required minLength={3} maxLength={500} autoComplete="off" /></label>
      <p>Leave the amount blank to use the standard budget. $0 allows no AI at all.</p>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <p role="status" hidden={!message}>{message}</p>
      <div className={styles.buttons}><button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save budget'}</button></div>
    </form>
  )
}

export function NoteForm({ bakeryId }: { bakeryId: string }) {
  const { run, busy, error, message } = useAdminAction()

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    if (await run({ action: 'add-bakery-note', target: bakeryId, note: String(new FormData(form).get('note')) })) form.reset()
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <label>New note<textarea name="note" required maxLength={2_000} /></label>
      <p>Only site owners see notes. Don’t write down passwords or a customer’s details.</p>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <p role="status" hidden={!message}>{message}</p>
      <div className={styles.buttons}><button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save note'}</button></div>
    </form>
  )
}

export function DeleteNote({ bakeryId, noteId }: { bakeryId: string; noteId: string }) {
  const { run, busy, error } = useAdminAction()
  return (
    <div className={styles.buttons}>
      <button type="button" className="secondary" disabled={busy} onClick={() => {
        if (window.confirm('Delete this note? This can’t be undone.')) void run({ action: 'delete-bakery-note', target: bakeryId, noteId })
      }}>Delete note</button>
      {error ? <p className="error" role="alert">{error}</p> : null}
    </div>
  )
}
