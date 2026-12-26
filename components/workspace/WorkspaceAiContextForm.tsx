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
    setSaved(`Imported ${payload.preview.conversationCount} conversation${payload.preview.conversationCount === 1 ? '' : 's'}. Catalog cues stay unlisted until you confirm them.`)
  }

  return (
    <div className="card">
      <h2>AI account context</h2>
      <p>ChatGPT, Claude, and Gemini sign-in cannot share chat history with DoughForge. Export your own conversations, then import that file or paste bakery notes. The preview stays on this bakery for later workspace and agent use. Nothing is sent to the AI provider.</p>
      <p className="muted">{currentPack.note}</p>
      <p className="muted">
        {currentPack.conversationCount} conversation{currentPack.conversationCount === 1 ? '' : 's'}
        {' · '}
        {currentPack.cueCount} cue{currentPack.cueCount === 1 ? '' : 's'}
      </p>
      {canWrite ? (
        <form onSubmit={previewImport}>
          <label>
            Source
            <select value={provider} onChange={(event) => setProvider(event.target.value as AiContextProvider | 'auto')}>
              <option value="auto">{providerLabel('auto')}</option>
              {AI_CONTEXT_PROVIDERS.map((value) => (
                <option key={value} value={value}>{providerLabel(value)}</option>
              ))}
            </select>
          </label>
          <label>
            Export file
            <input type="file" accept=".json,.zip,.txt,.md,application/json,application/zip,text/plain" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          </label>
          <label>
            Or paste notes or conversations.json
            <textarea value={text} onChange={(event) => setText(event.target.value)} rows={8} />
          </label>
          <button type="submit" disabled={pending}>{pending ? 'Reading…' : 'Preview AI context'}</button>
        </form>
      ) : (
        <p className="muted">Your role can read imported context. Owners and managers import it.</p>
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
          ) : <p className="muted">No catalog, hours, location, or ingredient cues were found. The conversation excerpts are still stored for later agent use.</p>}
          {canWrite ? <button type="button" onClick={applyImport} disabled={pending}>{pending ? 'Importing…' : 'Import this context'}</button> : null}
        </div>
      ) : null}
      {currentPack.imports.map((record) => (
        <div key={record.id}>
          <h3>{providerLabel(record.provider)}</h3>
          <p className="muted">{record.importedAt} · {record.conversationCount} conversations</p>
          <ul>
            {record.conversations.slice(0, 8).map((conversation) => (
              <li key={conversation.id}>{conversation.title}: {conversation.excerpt}</li>
            ))}
          </ul>
        </div>
      ))}
      {error ? <p className="error">{error}</p> : null}
      {saved ? <p className="ok">{saved}</p> : null}
    </div>
  )
}
