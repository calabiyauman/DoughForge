'use client'

import { MessageCircle, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import askStyles from '@/components/workspace/assistant/ask.module.css'
import type { DemoAssistant as DemoAssistantSession } from '@/lib/demo/assistant'
import { DemoAssistant, type DemoChat } from './DemoAssistant'

export function DemoAskPanel({ assistant, chat, hidden }: { assistant: DemoAssistantSession; chat: DemoChat; hidden?: boolean }) {
  const [open, setOpen] = useState(false)
  const panel = useRef<HTMLDialogElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  function show() {
    if (window.matchMedia('(max-width: 820px)').matches) panel.current?.showModal()
    else panel.current?.show()
    setOpen(true)
  }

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

  if (hidden) return null
  return (
    <>
      <div className={askStyles.bar} hidden={open}>
        <button ref={button} type="button" aria-haspopup="dialog" onClick={show}>
          <MessageCircle size={20} aria-hidden="true" /> Ask DoughForge
        </button>
      </div>
      <dialog ref={panel} className={askStyles.panel} aria-labelledby="demo-ask-title" onClose={() => setOpen(false)}>
        <div className={askStyles.head}>
          <h2 id="demo-ask-title">Ask DoughForge</h2>
          <button type="button" className="secondary" aria-label="Close Ask DoughForge" onClick={() => panel.current?.close()}>
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <div className={askStyles.body}>
          <DemoAssistant assistant={assistant} chat={chat} compact />
        </div>
      </dialog>
    </>
  )
}
