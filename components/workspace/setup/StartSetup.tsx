'use client'

import { useState } from 'react'
import { setupHref } from '@/lib/workspace/setupGuide'
import { saveAllSettings } from '../settingsSave'

export function StartSetup() {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function start() {
    setBusy(true)
    setError('')
    try {
      await saveAllSettings()
      const response = await fetch('/api/workspace/setup', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'start' }),
      })
      if (!response.ok) throw new Error('Couldn’t open the setup guide. Try again.')
      window.location.assign(setupHref('details'))
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Couldn’t open the setup guide. Try again.')
      setBusy(false)
    }
  }
  return (
    <p>
      <button type="button" className="secondary" disabled={busy} onClick={() => void start()}>Open the setup guide</button>
      {error ? <span className="error" role="alert"> {error}</span> : null}
    </p>
  )
}
