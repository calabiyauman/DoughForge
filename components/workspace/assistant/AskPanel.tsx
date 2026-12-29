'use client'

import { MessageCircle, X } from 'lucide-react'
import { usePathname } from 'next/navigation'
import { Component, useEffect, useRef, useState, type ReactNode } from 'react'
import type { AssistantView } from '@/lib/assistant/access'
import { ASK_EVENT } from './askBridge'
import { AssistantSurface } from './AssistantSurface'
import styles from './ask.module.css'

export function AskPanel({ view }: { view: AssistantView }) {
  const onHomePage = usePathname() === '/workspace'
  const [open, setOpen] = useState(false)
  const [started, setStarted] = useState(false)
  const panel = useRef<HTMLDialogElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  // The panel covers a phone's whole screen, so there it is modal. On a desktop the page stays usable beside it.
  function show() {
    if (window.matchMedia('(max-width: 820px)').matches) panel.current?.showModal()
    else panel.current?.show()
    setStarted(true)
    setOpen(true)
  }

  useEffect(() => {
    const listen = () => {
      if (panel.current && !panel.current.open) show()
    }
    window.addEventListener(ASK_EVENT, listen)
    return () => window.removeEventListener(ASK_EVENT, listen)
  }, [])

  useEffect(() => {
    if (!open) return
    function escape(event: KeyboardEvent) {
      const { target } = event
      if (event.key !== 'Escape' || event.defaultPrevented) return
      if (target === document.body || panel.current?.contains(target as Node)) panel.current?.close()
    }
    const trigger = button.current
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('keydown', escape)
      trigger?.focus()
    }
  }, [open])

  // The home page is the assistant already.
  if (onHomePage) return null
  return (
    <>
      <div className={styles.bar} hidden={open} data-assistant={view.state === 'ready' ? 'ready' : undefined}>
        <button ref={button} type="button" aria-haspopup="dialog" onClick={show}>
          <MessageCircle size={20} aria-hidden="true" /> Ask DoughForge
        </button>
      </div>
      <dialog ref={panel} className={styles.panel} aria-labelledby="ask-title" onClose={() => setOpen(false)}>
        <div className={styles.head}>
          <h2 id="ask-title">Ask DoughForge</h2>
          <button type="button" className="secondary" aria-label="Close Ask DoughForge" onClick={() => panel.current?.close()}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className={styles.body}>
          {started && <PanelBoundary><AssistantSurface view={view} compact /></PanelBoundary>}
        </div>
      </dialog>
    </>
  )
}

// A chat error must not take the rest of the workspace page down with it.
class PanelBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return <p role="alert">The assistant has a temporary problem. Reload the page to try again. The rest of your workspace isn’t affected.</p>
  }
}
