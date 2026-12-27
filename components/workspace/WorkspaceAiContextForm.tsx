'use client'

import { FormEvent, useState } from 'react'
import type { AiContextPack, AiContextPreview, AiContextProvider } from '@/lib/workspace/types'
import { AI_CONTEXT_PROVIDERS } from '@/lib/workspace/types'

function providerLabel(provider: AiContextProvider | 'auto'): string {
  switch (provider) {
    case 'auto':
      return 'Detect automatically'
    case 'chatgpt':
      return 'ChatGPT export'
    case 'claude':
      return 'Claude export'
    case 'gemini':
      return 'Gemini Takeout'
    case 'other':
      return 'Pasted notes'
    default: {
      const exhaustive: never = provider
      return exhaustive
    }
  }
}

export function WorkspaceAiContextForm({
  pack,
  canWrite,
}: {
  pack: AiContextPack
  canWrite: boolean
}) {
  const [provider, setProvider] = useState<AiContextProvider | 'auto'>('auto')
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<AiContextPreview | null>(null)
  const [currentPack, setCurrentPack] = useState(pack)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [pending, setPending] = useState(false)

  function buildForm(): FormData {
    const form = new FormData()
    form.set('provider', provider)
    form.set('text', text)
    if (file) form.set('file', file)
    return form
  }

  async function previewImport(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    setSaved('')
    const response = await fetch('/api/workspace/context/import', {
      method: 'POST',
      body: buildForm(),
    })
    const payload = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(payload.error || 'Could not read that AI export.')
      return
    }
    setPreview(payload.preview)
  }

  async function applyImport() {
    setPending(true)
    setError('')
    setSaved('')
    const response = await fetch('/api/workspace/context/import/apply', {
      method: 'POST',
      body: buildForm(),
    })
    const payload = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(payload.error || 'Could not import that AI context.')
      return
    }
    setPreview(payload.preview)
    setCurrentPack(payload.pack)
    setSaved(`Imported ${payload.preview.conversationCount} conversation${payload.preview.conversationCount === 1 ? '' : 's'}. Any products we found stay off your shop until you list them.`)
  }

  return (
    <div className="card">
      <div className="toolbar">
        <h2>Saved notes</h2>
        <p className="muted">{currentPack.conversationCount} saved</p>
      </div>
      {currentPack.imports.length ? null : <p>Nothing saved yet.</p>}
      {canWrite ? (
        <details className="quiet">
        <summary>Add notes</summary>
        <form onSubmit={previewImport}>
          <label>
            Paste your notes
            <textarea value={text} onChange={(event) => setText(event.target.value)} rows={8} />
          </label>
          <label>
            Or choose a file you exported from ChatGPT, Claude or Gemini
            <input type="file" accept=".json,.zip,.txt,.md,application/json,application/zip,text/plain" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          </label>
          <label>
            Where it’s from
            <select value={provider} onChange={(event) => setProvider(event.target.value as AiContextProvider | 'auto')}>
              <option value="auto">{providerLabel('auto')}</option>
              {AI_CONTEXT_PROVIDERS.map((value) => (
                <option key={value} value={value}>{providerLabel(value)}</option>
              ))}
            </select>
          </label>
          <div><button type="submit" disabled={pending}>{pending ? 'Reading…' : 'Read these notes'}</button></div>
        </form>
        </details>
      ) : (
        <p className="muted">Owners and managers add notes.</p>
      )}
      {preview ? (
        <div>
          <p>
            Detected {preview.provider}: {preview.conversationCount} conversation{preview.conversationCount === 1 ? '' : 's'}, {preview.messageCount} message{preview.messageCount === 1 ? '' : 's'}.
          </p>
          <ul>
            {preview.conversations.map((conversation) => (
              <li key={conversation.id}>{conversation.title}: {conversation.excerpt}</li>
            ))}
          </ul>
          {preview.cues.length > 0 ? (
            <ul>
              {preview.cues.map((cue) => (
                <li key={`${cue.kind}-${cue.name}`}>{cue.kind}: {cue.name}{cue.priceCents != null ? ` · $${(cue.priceCents / 100).toFixed(2)}` : ''}</li>
              ))}
            </ul>
          ) : <p className="muted">We didn’t spot any products, hours, places or ingredients. You can still save the notes.</p>}
          {canWrite ? <button type="button" onClick={applyImport} disabled={pending}>{pending ? 'Saving…' : 'Save these notes'}</button> : null}
        </div>
      ) : null}
      {currentPack.imports.map((record) => (
        <div key={record.id}>
          <h3>{providerLabel(record.provider)}</h3>
          <p className="muted">{new Date(record.importedAt).toLocaleDateString('en-US', { timeZone: 'UTC' })} · {record.conversationCount} saved</p>
          <ul>
            {record.conversations.slice(0, 8).map((conversation) => (
              <li key={conversation.id}>{conversation.title}: {conversation.excerpt}</li>
            ))}
          </ul>
        </div>
      ))}
      {error ? <p className="error" role="alert">{error}</p> : null}
      {saved ? <p className="ok" role="status">{saved}</p> : null}
    </div>
  )
}
