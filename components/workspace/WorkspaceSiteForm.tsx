'use client'

import { FormEvent, useState } from 'react'
import type { StorefrontSettings, WebsiteImportPreview } from '@/lib/workspace/types'

export function WorkspaceSiteForm({
  settings,
  sitePath,
  canWrite,
}: {
  settings: StorefrontSettings
  sitePath: string
  canWrite: boolean
}) {
  const [siteEnabled, setSiteEnabled] = useState(settings.siteEnabled)
  const [about, setAbout] = useState(settings.about)
  const [siteAvailableFrom, setSiteAvailableFrom] = useState(settings.siteAvailableFrom)
  const [siteAvailableUntil, setSiteAvailableUntil] = useState(settings.siteAvailableUntil)
  const [url, setUrl] = useState(settings.importedFromUrl)
  const [html, setHtml] = useState('')
  const [preview, setPreview] = useState<WebsiteImportPreview | null>(null)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [pending, setPending] = useState(false)

  async function saveSite(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    setSaved('')
    const response = await fetch('/api/workspace/site', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ siteEnabled, about, siteAvailableFrom, siteAvailableUntil }),
    })
    const payload = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(payload.error || 'Could not save the bakery site.')
      return
    }
    setSiteEnabled(payload.bakery.storefront.siteEnabled)
    setAbout(payload.bakery.storefront.about)
    setSiteAvailableFrom(payload.bakery.storefront.siteAvailableFrom)
    setSiteAvailableUntil(payload.bakery.storefront.siteAvailableUntil)
    setSaved('Bakery site saved.')
  }

  async function previewImport(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    setSaved('')
    const response = await fetch('/api/workspace/site/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, html }),
    })
    const payload = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(payload.error || 'Could not read that page.')
      return
    }
    setPreview(payload.preview)
  }

  async function applyImport() {
    setPending(true)
    setError('')
    setSaved('')
    const response = await fetch('/api/workspace/site/import/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, html }),
    })
    const payload = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(payload.error || 'Could not apply the import.')
      return
    }
    setPreview(payload.preview)
    setSaved(`Saved imported copy. Added ${payload.createdItems.length} catalog items.`)
  }

  return (
    <div>
      <p><a href={sitePath}>Open public bakery site</a></p>
      {canWrite ? (
        <form onSubmit={saveSite}>
          <label>
            <input type="checkbox" checked={siteEnabled} onChange={(event) => setSiteEnabled(event.target.checked)} />
            Public bakery site is open
          </label>
          <label>About<textarea value={about} onChange={(event) => setAbout(event.target.value)} rows={4} /></label>
          <div className="row">
            <label>Site available from<input type="date" value={siteAvailableFrom} onChange={(event) => setSiteAvailableFrom(event.target.value)} /></label>
            <label>Site available until<input type="date" value={siteAvailableUntil} onChange={(event) => setSiteAvailableUntil(event.target.value)} /></label>
          </div>
          <p className="muted">After the until date in the bakery timezone, the public site link shows a closed state. Leave the dates empty to keep the site available.</p>
          {error ? <p className="error">{error}</p> : null}
          {saved ? <p className="muted">{saved}</p> : null}
          <button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save site settings'}</button>
        </form>
      ) : <p className="muted">Your role can view the bakery site. Owners and managers edit it.</p>}
      {canWrite ? (
        <form onSubmit={previewImport}>
          <h3>Import a public page</h3>
          <p className="muted">Paste HTML or a public https URL. Import does not change the other website or take over its hosting. Kay & Rose live pages are not imported automatically.</p>
          <label>Public https URL<input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://example.com" /></label>
          <label>Or paste HTML<textarea value={html} onChange={(event) => setHtml(event.target.value)} rows={8} /></label>
          <div className="row">
            <button type="submit" disabled={pending}>{pending ? 'Reading…' : 'Preview import'}</button>
            <button type="button" className="secondary" disabled={pending || !preview} onClick={applyImport}>Apply reviewed import</button>
          </div>
        </form>
      ) : null}
      {preview ? (
        <div>
          <h3>Import preview</h3>
          <p><strong>{preview.name || 'No name found'}</strong></p>
          <p>{preview.intro}</p>
          {preview.hoursNotes.length > 0 ? <p className="muted">Hours cues: {preview.hoursNotes.join('; ')}</p> : null}
          {preview.locations.length > 0 ? <p className="muted">Location cues: {preview.locations.map((location) => `${location.city}, ${location.region}`).join('; ')}</p> : null}
          <ul>
            {preview.menuCues.map((cue) => (
              <li key={cue.name}>{cue.name}{cue.priceCents == null ? '' : ` · $${(cue.priceCents / 100).toFixed(2)}`}</li>
            ))}
          </ul>
          {preview.notes.map((note) => <p key={note} className="muted">{note}</p>)}
        </div>
      ) : null}
    </div>
  )
}
