'use client'

import { useState } from 'react'

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle')
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setState('copied')
    } catch {
      setState('failed')
    }
  }
  return (
    <>
      <button type="button" className="secondary" aria-label={label} onClick={() => void copy()}>{state === 'copied' ? 'Copied' : 'Copy'}</button>
      <span role="status" className="muted">{state === 'failed' ? 'Select the text above and copy it yourself.' : ''}</span>
    </>
  )
}
