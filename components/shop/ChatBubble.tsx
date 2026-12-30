'use client'

import { MessageCircle, X } from 'lucide-react'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { chatLabel, type ChatLink } from '@/lib/social/chatLinks'
import styles from './chat-bubble.module.css'

const OPEN_EVENT = 'df-chat-open'
const SIZE = 56
const EDGE = 16

// Opens the same panel from inside the page, for when the floating button has moved aside.
export function ChatOpener() {
  return (
    <button type="button" className={`secondary ${styles.opener}`} aria-haspopup="dialog"
      onClick={event => window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: event.currentTarget }))}>
      <MessageCircle size={18} aria-hidden="true" /> Chat with us
    </button>
  )
}

type Place = 'right' | 'left' | 'aside'

// Stays off the order form: the other corner if that's free, otherwise out of the way.
function placeFor(avoid: string): Place {
  const area = document.querySelector(avoid)?.getBoundingClientRect()
  if (!area) return 'right'
  const bottom = window.innerHeight - EDGE
  const covers = (left: number) => area.right > left && area.left < left + SIZE && area.bottom > bottom - SIZE && area.top < bottom
  if (!covers(window.innerWidth - EDGE - SIZE)) return 'right'
  return covers(EDGE) ? 'aside' : 'left'
}

// Plain links to Messenger and Instagram. No Meta script loads on the page.
export function ChatBubble({ name, links, sample = false, avoid }: { name: string; links: ChatLink[]; sample?: boolean; avoid?: string }) {
  const [open, setOpen] = useState(false)
  const [place, setPlace] = useState<Place>('right')
  const root = useRef<HTMLDivElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const id = useId()

  const close = useCallback((restore: boolean) => {
    setOpen(false)
    if (!restore) return
    const back = opener.current ?? toggle.current
    requestAnimationFrame(() => (back?.isConnected ? back : toggle.current)?.focus())
  }, [])

  useEffect(() => {
    const show = (event: Event) => {
      opener.current = (event as CustomEvent<HTMLElement>).detail
      setOpen(true)
    }
    window.addEventListener(OPEN_EVENT, show)
    return () => window.removeEventListener(OPEN_EVENT, show)
  }, [])

  useEffect(() => {
    if (!avoid) return
    const check = () => setPlace(placeFor(avoid))
    check()
    const observer = new ResizeObserver(check)
    const area = document.querySelector(avoid)
    if (area) observer.observe(area)
    observer.observe(document.body)
    window.addEventListener('scroll', check, { passive: true })
    window.addEventListener('resize', check)
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', check)
      window.removeEventListener('resize', check)
    }
  }, [avoid])

  useEffect(() => {
    if (!open) return
    const actions = [...(panel.current?.querySelectorAll<HTMLElement>('a') ?? [])]
    ;(actions.find(action => action.offsetParent !== null) ?? panel.current)?.focus()
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close(true) }
    const onPointer = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) close(false) }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [open, close])

  if (!links.length) return null

  return (
    <div ref={root} className={styles.root} data-chat="" data-place={place === 'aside' && open ? 'right' : place}
      onBlur={event => { if (open && event.relatedTarget && !root.current?.contains(event.relatedTarget)) close(false) }}>
      {open ? (
        <div ref={panel} id={id} className={styles.panel} role="dialog" aria-labelledby={`${id}-title`} tabIndex={-1}>
          <div className={styles.head}>
            <h2 id={`${id}-title`}>{name}</h2>
            <button type="button" className={styles.close} aria-label="Close chat" onClick={() => close(true)}><X size={20} aria-hidden="true" /></button>
          </div>
          {links.map(({ channel, url }) => (
            <a key={channel} href={url} className={`${styles.action} ${channel === 'instagram' ? styles.instagram : ''}`}
              {...(sample ? {} : { target: '_blank', rel: 'noopener noreferrer' })}>
              {chatLabel(channel)}
            </a>
          ))}
        </div>
      ) : null}
      <button ref={toggle} type="button" className={styles.toggle} aria-label={open ? 'Close chat' : `Chat with ${name}`}
        aria-expanded={open} aria-haspopup="dialog" aria-controls={open ? id : undefined}
        onClick={() => { if (open) close(true); else { opener.current = null; setOpen(true) } }}>
        {open ? <X size={24} aria-hidden="true" /> : <MessageCircle size={26} aria-hidden="true" />}
      </button>
    </div>
  )
}
