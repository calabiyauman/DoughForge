import { useEffect, useRef, useState } from 'react'
import { OrderEmailPreview } from '@/components/workspace/OrderEmailPreview'
import type { PastChange } from '@/lib/assistant/chats'
import { ChatImages } from './ChatImages'
import { RejectedAction, type AssistantSession, type Decision, type PendingAction, type ShownImage } from './session'
import styles from './assistant.module.css'

type ReviewProps = {
  session: Pick<AssistantSession, 'actions'>
  threadId: string | null
  responding: boolean
  revision: number
  note?: string
}

function outcomeLabel(outcome: PastChange['outcome']): string {
  switch (outcome) {
    case 'saved': return 'Saved'
    case 'dismissed': return 'Dismissed'
    case 'not-saved': return 'Not saved'
    case 'check': return 'May have been saved. Check your workspace.'
    case 'expired': return 'Not answered in time, so nothing was saved'
    default: {
      const exhaustive: never = outcome
      return exhaustive
    }
  }
}

// Takes no room until the assistant proposes a change or the chat has earlier ones.
export function ActionReview({ session, threadId, responding, revision, note }: ReviewProps) {
  const [actions, setActions] = useState<PendingAction[]>([])
  const [history, setHistory] = useState<PastChange[]>([])
  const [images, setImages] = useState<ShownImage[]>([])
  const [loadedRevision, setLoadedRevision] = useState<number | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const deciding = useRef(false)
  const loading = threadId !== null && (responding || loadedRevision !== revision)

  useEffect(() => {
    if (!threadId || busy || responding) return
    let active = true
    setLoadedRevision(null)
    setError('')
    session.actions({ type: 'list', threadId }).then(({ actions: items, history: past = [], images: shown = [] }) => {
      if (!active) return
      setHistory(past)
      setImages(shown)
      setActions(items.filter(item => Date.parse(item.expiresAt) > Date.now()))
      setLoadedRevision(revision)
    }).catch(() => {
      if (!active) return
      setActions([])
      setError('Couldn’t load pending changes.')
    })
    return () => { active = false }
  }, [session, threadId, revision, refresh, busy, responding])

  // The last result mustn't sit above a new change, where it would read as already confirmed.
  useEffect(() => {
    if (responding) setStatus('')
  }, [responding])

  useEffect(() => {
    if (!actions.length) return
    const next = Math.min(...actions.map(item => Date.parse(item.expiresAt)))
    const timer = window.setTimeout(() => {
      setActions(items => items.filter(item => Date.parse(item.expiresAt) > Date.now()))
      setRefresh(value => value + 1)
    }, Math.max(0, next - Date.now()))
    return () => window.clearTimeout(timer)
  }, [actions])

  async function decide(type: Decision, item: PendingAction, email?: string) {
    if (!threadId || loading || deciding.current || Date.parse(item.expiresAt) <= Date.now()) return
    deciding.current = true
    setBusy(true)
    setStatus(type === 'confirm' ? 'Confirming…' : 'Dismissing…')
    try {
      const result = await session.actions({ type, threadId, id: item.id, ...(email && { email }) })
      const emailed = result.email?.message ?? (item.email ? 'No email was sent.' : '')
      setStatus(type === 'confirm' ? `Change confirmed. ${emailed}`.trim() : 'Change dismissed.')
    } catch (error) {
      setStatus(error instanceof RejectedAction ? error.message
        : 'Couldn’t verify the outcome. Check your workspace before trying again.')
    } finally {
      setActions(items => items.filter(action => action.id !== item.id))
      deciding.current = false
      setBusy(false)
      setRefresh(value => value + 1)
    }
  }

  return (
    <aside className={`card ${styles.review}`} aria-labelledby="review-title">
      <h2 id="review-title" className={styles.reviewTitle} hidden={!actions.length && !error}>Check this change</h2>
      <div role="status">{status && <p className={styles.said}>{status}</p>}</div>
      {error && <>
        <p role="alert">{error}</p>
        <button type="button" className="secondary" onClick={() => setRefresh(value => value + 1)}>Refresh changes</button>
      </>}
      {!loading && actions.map(item => (
        <article key={item.id} aria-label="Proposed change">
          {item.customer && <p>Customer: <strong dir="auto">{item.customer}</strong></p>}
          <p dir="auto" className={styles.preview}>{item.preview}</p>
          {item.email && <OrderEmailPreview email={item.email} />}
          <small>Nothing is saved until you confirm. You have until <time dateTime={item.expiresAt}>{new Date(item.expiresAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</time>.</small>
          <div className={styles.buttons}>
            {item.email?.available && <button type="button" disabled={busy} onClick={() => decide('confirm', item, item.email?.available ? item.email.fingerprint : undefined)}>Confirm and send email</button>}
            <button type="button" disabled={busy} className={item.email?.available ? 'secondary' : undefined} onClick={() => decide('confirm', item)}>
              {item.email?.available ? 'Confirm without email' : 'Confirm'}
            </button>
            <button type="button" disabled={busy} className="secondary" onClick={() => decide('dismiss', item)}>Dismiss</button>
          </div>
        </article>
      ))}
      <ChatImages images={images} />
      {history.length > 0 && <details>
        <summary>Earlier changes in this chat ({history.length})</summary>
        <ul>{[...history].reverse().map(({ id, summary, at, outcome }) => (
          <li key={id}><span dir="auto">{summary}</span><strong>{outcomeLabel(outcome)}</strong><time dateTime={at}>{new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</time></li>
        ))}</ul>
      </details>}
      {note && actions.length > 0 && <p>{note}</p>}
    </aside>
  )
}
