import { useCallback, useEffect, useState } from 'react'
import { splitLinks } from '@/lib/adminInbox/links'
import { FOLDER_NAMES, type Folder, type InboxMessage, type Thread, type ThreadAction, type ThreadState } from '@/lib/adminInbox/types'
import styles from './admin-inbox.module.css'
import { ComposeForm } from './ComposeForm'
import { inboxRequest } from './inboxRequest'
import type { useDrafts } from './useDrafts'

const ACTIONS: Record<Folder, Array<[ThreadAction, string]>> = {
  inbox: [['archive', 'Archive'], ['spam', 'Mark as spam'], ['trash', 'Delete'], ['unread', 'Mark unread']],
  sent: [['archive', 'Archive'], ['trash', 'Delete']],
  archive: [['inbox', 'Move to Inbox'], ['spam', 'Mark as spam'], ['trash', 'Delete']],
  spam: [['inbox', 'Not spam'], ['trash', 'Delete']],
  trash: [['inbox', 'Restore']],
}

export function fileSize(bytes: number | null): string {
  if (bytes === null) return 'size unknown'
  if (bytes < 1_000) return `${bytes} bytes`
  return bytes < 1_000_000 ? `${Math.round(bytes / 1_000)} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`
}

export function when(value: string): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

export function Message({ message }: { message: InboxMessage }) {
  return (
    <li className="card">
      <div className={styles.messageHead}>
        <div>
          <strong>{message.direction === 'outbound' ? 'You' : message.from}</strong>
          <span>To {message.to.join(', ') || 'unknown'}{message.cc.length ? `. Copied to ${message.cc.join(', ')}` : ''}</span>
        </div>
        <time dateTime={message.receivedAt}>{when(message.receivedAt)}</time>
      </div>
      {message.replyDiffers ? <p className={styles.problem}>Replies go to a different address: {message.replyTo.join(', ')}</p> : null}
      <div className={styles.text}>
        {message.text ? splitLinks(message.text).map((part, index) => part.href
          ? <a key={index} href={part.href} target="_blank" rel="noopener noreferrer nofollow">{part.text}</a> : part.text)
          : <em>This email has no text.</em>}
      </div>
      {message.shortened ? <p>This email is long, so only the start is shown. Open it in Resend to read the rest.</p> : null}
      {message.fromHtml ? <p className={styles.small}>Changed to plain text. Images and formatting were removed.</p> : null}
      {message.attachments.length ? (
        <div className={styles.files}>
          <strong>Attachments</strong>
          <ul>{message.attachments.map((file, index) => <li key={index}>{file.name} ({fileSize(file.size)})</li>)}</ul>
          <p className={styles.small}>To download a file, open this conversation in the Resend dashboard. Only open files you were expecting.</p>
        </div>
      ) : null}
    </li>
  )
}

export function ThreadView({ threadId, drafts, onMoved, version }: {
  threadId: string
  drafts: ReturnType<typeof useDrafts>
  onMoved: (message: string) => void
  // Goes up after a reply is sent, to load the conversation again.
  version: number
}) {
  const [thread, setThread] = useState<Thread | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const act = useCallback((action: ThreadAction) => inboxRequest<ThreadState>(`/threads/${threadId}`, { method: 'PATCH', body: { action } }), [threadId])

  useEffect(() => {
    let current = true
    setError('')
    inboxRequest<Thread>(`/threads/${threadId}`).then((loaded) => {
      if (!current) return
      setThread(loaded)
      // If this fails the conversation just stays unread.
      if (!loaded.read) void act('read').catch(() => undefined)
    }, (problem: Error) => { if (current) setError(problem.message) })
    return () => { current = false }
  }, [threadId, version, act])

  async function run(work: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Something went wrong. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const move = (action: ThreadAction) => run(async () => {
    const { folder } = await act(action)
    onMoved(action === 'unread' ? 'Marked as unread.' : `Moved to ${FOLDER_NAMES[folder]}.${folder === 'trash' ? ' Resend deletes it for good after 30 days.' : ''}`)
  })
  const showNewer = () => run(async () => {
    const page = await inboxRequest<Thread>(`/threads/${threadId}?after=${thread?.messages.at(-1)?.id}`)
    setThread((shown) => shown && { ...page, messages: [...shown.messages, ...page.messages] })
  })

  const last = thread?.messages.at(-1)
  return (
    <section aria-labelledby="thread-title">
      <h2 id="thread-title" tabIndex={-1}>{thread ? thread.subject || '(No subject)' : error ? 'Conversation' : 'Loading…'}</h2>
      <p role="alert" className={error ? styles.problem : styles.quietAlert}>{error}</p>
      {thread ? (
        <>
          <div className={styles.buttons}>
            {ACTIONS[thread.folder].map(([action, label]) => (
              <button key={action} type="button" className="secondary" disabled={busy} onClick={() => void move(action)}>{label}</button>
            ))}
          </div>
          <p className={styles.small}>Anyone can fake a sender’s name or address. Check where a link goes before you open it.</p>
          <ol className={styles.messages}>{thread.messages.map((message) => <Message key={message.id} message={message} />)}</ol>
          {thread.hasMore ? <button type="button" className="secondary" disabled={busy} onClick={() => void showNewer()}>Show newer messages</button>
            : last && thread.folder !== 'trash' && thread.folder !== 'spam' ? (
              <ComposeForm draft={drafts.draft(threadId)} replyTo={last.replyTo} onEdit={(values) => drafts.edit(threadId, values)}
                onDiscard={() => drafts.discard(threadId)} onSend={() => void drafts.send(threadId, { kind: 'reply', threadId, emailId: last.id })} />
            ) : null}
        </>
      ) : null}
    </section>
  )
}
