import type { FormEvent } from 'react'
import { MAX_BODY, MAX_SUBJECT } from '@/lib/adminInbox/types'
import styles from './admin-inbox.module.css'
import type { Draft, DraftText } from './useDrafts'

export function ComposeForm({ draft, replyTo, onEdit, onSend, onDiscard }: {
  draft: Draft
  // Set for a reply. Resend chooses the recipients from the message being answered.
  replyTo?: string[]
  onEdit: (values: Partial<DraftText>) => void
  onSend: () => void
  onDiscard: () => void
}) {
  const busy = draft.status === 'sending'
  const submit = (event: FormEvent) => {
    event.preventDefault()
    onSend()
  }
  return (
    <form className={styles.compose} onSubmit={submit} aria-label={replyTo ? 'Reply' : 'New email'}>
      {replyTo ? <p>Your reply goes to <strong>{replyTo.join(', ')}</strong></p> : (
        <>
          <label>To
            <input value={draft.to} onChange={(event) => onEdit({ to: event.target.value })} required disabled={busy}
              inputMode="email" autoCapitalize="none" autoComplete="off" spellCheck={false} placeholder="name@example.com" />
          </label>
          <label>Subject
            <input value={draft.subject} onChange={(event) => onEdit({ subject: event.target.value })} required disabled={busy} maxLength={MAX_SUBJECT} autoComplete="off" />
          </label>
        </>
      )}
      <label>Message
        <textarea value={draft.text} onChange={(event) => onEdit({ text: event.target.value })} required disabled={busy} maxLength={MAX_BODY} rows={replyTo ? 6 : 12} />
      </label>
      <p role="alert" className={draft.notice ? styles.problem : styles.quietAlert}>{draft.notice}</p>
      <div className={styles.buttons}>
        <button type="submit" disabled={busy}>{busy ? 'Sending…' : draft.status === 'unknown' ? 'I checked Sent. Send again' : replyTo ? 'Send reply' : 'Send'}</button>
        {draft.status === 'unknown' ? <a href="#sent">Check Sent</a> : null}
        <button type="button" className="secondary" disabled={busy} onClick={onDiscard}>Discard</button>
      </div>
    </form>
  )
}
