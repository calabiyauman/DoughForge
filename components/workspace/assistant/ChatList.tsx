import { MoreHorizontal, Pin, Plus } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { AreaIcon, AreaTag } from '@/components/workspace/Area'
import { CHAT_RETENTION_MONTHS, filterChats, MAX_TITLE_LENGTH, type ChatChanges, type ChatSummary } from '@/lib/assistant/chats'
import { AREA_STYLE, AREAS, isArea, type Area } from '@/lib/workspace/areas'
import styles from './chats.module.css'

const SEARCH_FROM = 5 // Fewer chats than this are easy to scan.

type ChatListProps = {
  chats: ChatSummary[] | null
  problem: string
  current: string | null
  busy: boolean
  onOpen: (id: string) => void
  onNew: () => void
  onChange: (chat: ChatSummary, changes: ChatChanges) => Promise<boolean>
  onDelete: (chat: ChatSummary) => Promise<boolean>
  onDeleteAll: () => Promise<boolean>
  onRetry: () => void
}

function when(iso: string): string {
  const date = new Date(iso)
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(date).setHours(0, 0, 0, 0)) / 86_400_000)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(days > 300 && { year: 'numeric' }) })
}

export function ChatList({ chats, problem, current, busy, onOpen, onNew, onChange, onDelete, onDeleteAll, onRetry }: ChatListProps) {
  const [search, setSearch] = useState('')
  const [area, setArea] = useState<Area | ''>('')
  const [menu, setMenu] = useState('')
  const [clearing, setClearing] = useState(false)
  const shown = filterChats(chats ?? [], search, area)
  const several = (chats?.length ?? 0) >= SEARCH_FROM

  return (
    <section className={styles.chats} aria-labelledby="chats-title">
      <div className={styles.top}>
        <h2 id="chats-title" tabIndex={-1}>Your chats</h2>
        <button type="button" className="secondary" onClick={onNew}><Plus size={16} aria-hidden="true" />New</button>
      </div>
      {several && <div className={styles.find}>
        <input type="search" aria-label="Search chats by name" placeholder="Search" value={search} onChange={event => setSearch(event.target.value)} />
        <select aria-label="Show chats about" value={area} onChange={event => setArea(isArea(event.target.value) ? event.target.value : '')}>
          <option value="">All areas</option>
          {AREAS.map(id => <option key={id} value={id}>{AREA_STYLE[id].label}</option>)}
        </select>
      </div>}
      {problem && <div role="alert" className={styles.problem}>
        <p>{problem}</p>
        {!chats && <button type="button" className="secondary" onClick={onRetry}>Try again</button>}
      </div>}
      {!chats ? !problem && <p role="status">Loading your chats…</p>
        : !chats.length ? <p>Nothing here yet. Ask a question and it’s saved here, just for you.</p>
        : !shown.length ? <p role="status">No chats match.</p> : null}
      {shown.length > 0 && <ul>
        {shown.map(chat => (
          <li key={chat.id} className={chat.id === current ? styles.current : undefined}>
            <div className={styles.row}>
              <button
                type="button" className={styles.open} aria-current={chat.id === current ? 'true' : undefined} disabled={busy}
                onClick={() => onOpen(chat.id)}
              >
                <strong dir="auto">{chat.title}</strong>
                <span><AreaTag area={chat.area} />{chat.pinned && <span className={styles.pin}><Pin size={13} aria-hidden="true" />Pinned</span>}<small>{when(chat.lastUsedAt)}</small></span>
              </button>
              <button
                type="button" className={styles.more} aria-label={`Options for ${chat.title}`} aria-expanded={menu === chat.id}
                onClick={() => setMenu(menu === chat.id ? '' : chat.id)}
              >
                <MoreHorizontal size={20} aria-hidden="true" />
              </button>
            </div>
            {menu === chat.id && <ChatOptions chat={chat} onChange={onChange} onDelete={onDelete} onClose={() => setMenu('')} />}
          </li>
        ))}
      </ul>}
      <p className={styles.kept}>
        Only you can see your chats. Each one is kept for {CHAT_RETENTION_MONTHS} months after you last use it, or until you delete it.
      </p>
      {!!chats?.length && (clearing
        ? <Confirm question={`Delete all ${chats.length} chats? This can’t be undone.`} yes="Delete all" onYes={onDeleteAll} onClose={() => setClearing(false)} />
        : <button type="button" className={styles.quiet} disabled={busy} onClick={() => setClearing(true)}>Delete all chats</button>)}
    </section>
  )
}

function ChatOptions({ chat, onChange, onDelete, onClose }: Pick<ChatListProps, 'onChange' | 'onDelete'> & { chat: ChatSummary; onClose: () => void }) {
  const [title, setTitle] = useState(chat.title)
  const [deleting, setDeleting] = useState(false)
  const panel = useRef<HTMLDivElement>(null)

  function escape(event: KeyboardEvent) {
    if (event.key !== 'Escape') return
    // Closes this menu only, not the Ask DoughForge panel around it.
    event.preventDefault()
    const trigger = panel.current?.parentElement?.querySelector<HTMLElement>('[aria-expanded]')
    onClose()
    trigger?.focus()
  }

  async function rename(event: FormEvent) {
    event.preventDefault()
    if (await onChange(chat, { title })) onClose()
  }

  if (deleting) {
    return <div ref={panel} className={styles.options} onKeyDown={escape}>
      <Confirm question="Delete this chat? This can’t be undone." yes="Delete" onYes={() => onDelete(chat)} onClose={() => setDeleting(false)} />
    </div>
  }
  return (
    <div ref={panel} className={styles.options} role="group" aria-label={`Options for ${chat.title}`} onKeyDown={escape}>
      <form onSubmit={rename}>
        <label>Name<input value={title} maxLength={MAX_TITLE_LENGTH} required onChange={event => setTitle(event.target.value)} /></label>
        <button type="submit" className="secondary" disabled={!title.trim() || title === chat.title}>Rename</button>
      </form>
      <fieldset>
        <legend>Area</legend>
        {AREAS.map(area => (
          <button
            key={area} type="button" aria-pressed={area === chat.area} style={{ color: AREA_STYLE[area].color, background: AREA_STYLE[area].soft }}
            onClick={() => void onChange(chat, { area })}
          >
            <AreaIcon area={area} size={16} />{AREA_STYLE[area].label}
          </button>
        ))}
      </fieldset>
      <div className={styles.actions}>
        <button type="button" className="secondary" onClick={() => void onChange(chat, { pinned: !chat.pinned })}>{chat.pinned ? 'Unpin' : 'Pin to top'}</button>
        <button type="button" className={`secondary ${styles.danger}`} onClick={() => setDeleting(true)}>Delete</button>
      </div>
    </div>
  )
}

function Confirm({ question, yes, onYes, onClose }: { question: string; yes: string; onYes: () => Promise<boolean>; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const keep = useRef<HTMLButtonElement>(null)
  useEffect(() => keep.current?.focus(), [])

  async function confirm() {
    setBusy(true)
    await onYes()
    setBusy(false)
    onClose()
  }

  return (
    <div className={styles.confirm} role="group" aria-label={question}>
      <p>{question}</p>
      <div className={styles.actions}>
        <button ref={keep} type="button" className="secondary" disabled={busy} onClick={onClose}>Keep</button>
        <button type="button" className={`secondary ${styles.danger}`} disabled={busy} onClick={() => void confirm()}>{busy ? 'Deleting…' : yes}</button>
      </div>
    </div>
  )
}
