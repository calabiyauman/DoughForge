'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { askAssistant } from './askBridge'

export function useAssistantReady() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const look = () => {
      const found = !!document.querySelector('[data-assistant=ready]')
      setReady(found)
      return found
    }
    if (look()) return
    const watch = new MutationObserver(() => { if (look()) watch.disconnect() })
    watch.observe(document.body, { childList: true, subtree: true })
    const stop = window.setTimeout(() => watch.disconnect(), 10_000)
    return () => { watch.disconnect(); window.clearTimeout(stop) }
  }, [])
  return ready
}

export function AskAbout({ prompt, about, children }: { prompt: string; about: string; children: string }) {
  if (!useAssistantReady()) return null
  return <button type="button" className="secondary" aria-label={`${children}: ${about}`} onClick={() => askAssistant(prompt)}>{children}</button>
}
