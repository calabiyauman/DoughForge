'use client'

import { useState } from 'react'
import { useSave } from '@/components/workspace/useSave'

export function ChatButtonSetting({ bakeryId, on, ready, canWrite }: { bakeryId: string; on: boolean; ready: boolean; canWrite: boolean }) {
  const { save, pending, error } = useSave()
  const [checked, setChecked] = useState(on)
  const [done, setDone] = useState(false)

  async function change(next: boolean) {
    setChecked(next)
    setDone(false)
    const result = await save<{ on: boolean }>('PATCH', '/api/workspace/chat-button', { bakeryId, on: next })
    setChecked(result ? result.on : !next)
    setDone(!!result)
  }

  if (!canWrite) return <p>The chat button is {ready && checked ? 'on' : 'off'}. The owner changes this.</p>

  return (
    <div>
      <p>Adds a chat button to your shop and bakery site. It opens Messenger, and messages arrive in your Inbox.</p>
      {ready ? (
        <label className="agree">
          <input type="checkbox" checked={checked} disabled={pending} onChange={event => void change(event.target.checked)} />
          Show the chat button
        </label>
      ) : <p>Connect your Facebook Page and allow messages to use it. <a href="/workspace/connections#facebook">Connected Accounts</a></p>}
      {error ? <p className="error" role="alert">{error}</p> : null}
      {done ? <p className="ok" role="status">Saved.</p> : null}
    </div>
  )
}
