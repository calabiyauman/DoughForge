'use client'

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { FOLDER_NAMES, FOLDERS, MAX_SEARCH, type Folder, type ThreadList } from '@/lib/adminInbox/types'
import styles from './admin-inbox.module.css'
import { ComposeForm } from './ComposeForm'
import { inboxRequest, InboxRequestError } from './inboxRequest'
import { ThreadView, when } from './ThreadView'
import { useDrafts } from './useDrafts'

const CHECK_EVERY = 60_000

type View = { page: Folder | 'new' } | { page: 'thread'; id: string }

// The part of the address after "#" picks what's shown, so the browser's Back button works.
function readView(hash: string): View {
  const value = hash.replace(/^#/, '')
  if (value.startsWith('thread=')) return { page: 'thread', id: value.slice(7) }
  return { page: value === 'new' ? 'new' : FOLDERS.find((folder) => folder === value) ?? 'inbox' }
}

export function AdminInbox({ address }: { address: string }) {
  const [view, setView] = useState<View>({ page: 'inbox' })
  const [folder, setFolder] = useState<Folder>('inbox')
  const [typed, setTyped] = useState('')
  const [search, setSearch] = useState('')
  // The last conversation of each page before this one.
  const [cursors, setCursors] = useState<string[]>([])
  const [list, setList] = useState<ThreadList | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [version, setVersion] = useState(0)
  const latest = useRef(0)
  const checkedAt = useRef(0)
  const page = useRef<HTMLDivElement>(null)
  const moved = useRef(false)
  const after = cursors.at(-1)

  const load = useCallback(async () => {
    const turn = ++latest.current
    checkedAt.current = Date.now()
    setLoading(true)
    try {
      const query = new URLSearchParams({ folder, ...(search && { q: search }), ...(after && { after }) })
      const next = await inboxRequest<ThreadList>(`?${query}`)
      if (turn !== latest.current) return
      setList(next)
      setError('')
    } catch (problem) {
      if (turn !== latest.current) return
      // The conversation this page started after was moved, so begin again.
      if (after && problem instanceof InboxRequestError && problem.code === 'not-found') {
        setCursors([])
        setNotice('This folder changed, so you’re back on the first page.')
      } else setError(problem instanceof Error ? problem.message : 'The inbox didn’t load.')
    } finally {
      if (turn === latest.current) setLoading(false)
    }
  }, [folder, search, after])

  const drafts = useDrafts((message) => {
    setNotice(message)
    setVersion((current) => current + 1)
    if (readView(window.location.hash).page === 'new') window.location.hash = 'sent'
    else void load()
  })

  useEffect(() => {
    const follow = (event?: Event) => {
      const next = readView(window.location.hash)
      setView(next)
      if (event) moved.current = true
      if (next.page !== 'new' && next.page !== 'thread') setFolder(next.page)
    }
    follow()
    window.addEventListener('hashchange', follow)
    return () => window.removeEventListener('hashchange', follow)
  }, [])

  // The link that was clicked is gone, so keyboard and screen reader users start at the new heading.
  useEffect(() => {
    if (moved.current) page.current?.querySelector('h2')?.focus()
    moved.current = false
  }, [view])

  // Clears the old folder's conversations, so they can't be mistaken for this one's.
  useEffect(() => {
    setList(null)
    setCursors([])
  }, [folder, search])

  const showingList = view.page !== 'new' && view.page !== 'thread'
  useEffect(() => { if (showingList) void load() }, [load, showingList])

  useEffect(() => {
    const check = () => {
      if (document.visibilityState === 'visible' && Date.now() - checkedAt.current >= CHECK_EVERY) void load()
    }
    const timer = setInterval(check, CHECK_EVERY / 4)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [load])

  const submitSearch = (event: FormEvent) => {
    event.preventDefault()
    setSearch(typed.trim())
  }
  const clearSearch = () => {
    setTyped('')
    setSearch('')
  }

  return (
    <div className={styles.inbox} ref={page}>
      <div className={styles.top}>
        <p>{address}</p>
        <a className="btn" href="#new">New email</a>
      </div>
      <nav className={styles.folders} aria-label="Email folders">
        {FOLDERS.map((name) => (
          <a key={name} href={`#${name}`} aria-current={view.page === name ? 'page' : undefined} onClick={() => { setNotice(''); clearSearch() }}>
            {FOLDER_NAMES[name]}{name === 'inbox' && list?.unread ? ` (${list.unread} unread)` : ''}
          </a>
        ))}
      </nav>
      <p role="status" className={notice ? styles.notice : styles.quietAlert}>{notice}</p>

      {view.page === 'new' ? (
        <section aria-labelledby="new-title">
          <h2 id="new-title" tabIndex={-1}>New email</h2>
          <ComposeForm draft={drafts.draft('new')} onEdit={(values) => drafts.edit('new', values)} onDiscard={() => { drafts.discard('new'); window.location.hash = folder }}
            onSend={() => void drafts.send('new', { kind: 'new' })} />
        </section>
      ) : view.page === 'thread' ? (
        <>
          <a className={styles.back} href={`#${folder}`}>Back to {FOLDER_NAMES[folder]}</a>
          <ThreadView key={view.id} threadId={view.id} drafts={drafts} version={version}
            onMoved={(message) => { setNotice(message); window.location.hash = folder }} />
        </>
      ) : (
        <section aria-labelledby="folder-title">
          <h2 id="folder-title" tabIndex={-1}>{search ? `Search in ${FOLDER_NAMES[folder]}` : FOLDER_NAMES[folder]}</h2>
          <form className={styles.search} role="search" onSubmit={submitSearch}>
            <label htmlFor="inbox-search">Search {FOLDER_NAMES[folder]}</label>
            <input id="inbox-search" type="search" value={typed} maxLength={MAX_SEARCH} onChange={(event) => setTyped(event.target.value)} />
            <button type="submit" className="secondary">Search</button>
            {search ? <button type="button" className="secondary" onClick={clearSearch}>Clear</button> : null}
            <button type="button" className="secondary" disabled={loading} onClick={() => { setNotice(''); void load() }}>{loading ? 'Loading…' : 'Refresh'}</button>
          </form>
          {search ? <p className={styles.small}>Emails from the last minute may not show up in a search yet.</p> : null}
          {folder === 'trash' ? <p className={styles.small}>Resend deletes these for good 30 days after they were moved here.</p> : null}
          <p role="alert" className={error ? styles.problem : styles.quietAlert}>{error ? `${error}${list ? ' This list may be out of date.' : ''}` : ''}</p>
          {list ? list.threads.length === 0 ? <p>{search ? 'Nothing matched.' : 'No emails here.'}</p> : (
            <ul className={styles.list}>
              {list.threads.map((thread) => (
                <li key={thread.id}>
                  <a href={`#thread=${thread.id}`} className={thread.read ? undefined : styles.unread} onClick={() => setNotice('')}>
                    <span className={styles.who}>
                      {thread.read ? null : <span className={styles.mark}>Unread</span>}
                      {folder === 'sent' || thread.from === address || thread.from.endsWith(`<${address}>`) ? `To ${thread.to.join(', ')}` : thread.from || 'Unknown sender'}
                    </span>
                    <span className={styles.subject}>
                      {thread.subject || '(No subject)'}{thread.emailCount > 1 ? ` (${thread.emailCount})` : ''}{thread.hasAttachment ? ' · Attachment' : ''}
                    </span>
                    <time dateTime={thread.receivedAt}>{when(thread.receivedAt)}</time>
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
          {list && (cursors.length || list.hasMore) ? (
            <div className={styles.buttons}>
              <button type="button" className="secondary" disabled={loading || !cursors.length} onClick={() => setCursors(cursors.slice(0, -1))}>Newer</button>
              <button type="button" className="secondary" disabled={loading || !list.hasMore || !list.threads.length}
                onClick={() => setCursors([...cursors, list.threads[list.threads.length - 1].id])}>Older</button>
            </div>
          ) : null}
        </section>
      )}
    </div>
  )
}
