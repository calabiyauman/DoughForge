'use client'

import { FormEvent, useState } from 'react'
import type { StorefrontSettings, WebsiteImportPreview } from '@/lib/workspace/types'

export function WorkspaceSiteForm({
  settings,
  canWrite,
}: {
  settings: StorefrontSettings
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
    setSaved(`Details saved. Added ${payload.createdItems.length} ${payload.createdItems.length === 1 ? 'product' : 'products'}.`)
  }

  return (
    <div>

      {canWrite ? (
        <form onSubmit={saveSite}>
          <label className="agree">
            <input type="checkbox" checked={siteEnabled} onChange={(event) => setSiteEnabled(event.target.checked)} />
            My bakery site is live
          </label>
          <label>About your bakery<textarea value={about} onChange={(event) => setAbout(event.target.value)} rows={5} /></label>
          <details>
          <summary>More options</summary>
          <div className="row">
            <label>Show the site from<input type="date" value={siteAvailableFrom} onChange={(event) => setSiteAvailableFrom(event.target.value)} /></label>
            <label>Show the site until<input type="date" value={siteAvailableUntil} onChange={(event) => setSiteAvailableUntil(event.target.value)} /></label>
          </div>
          <p className="muted">Outside these dates the page says it’s closed. Leave them empty to keep it open.</p>
          </details>
          {error ? <p className="error" role="alert">{error}</p> : null}
          {saved ? <p className="ok" role="status">{saved}</p> : null}
          <div><button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save site'}</button></div>
        </form>
      ) : <p>Your bakery site is {settings.siteEnabled ? 'live' : 'turned off'}. Owners and managers edit it.</p>}
      {canWrite ? (
        <details className="quiet">
        <summary>Copy details from another website</summary>
        <form onSubmit={previewImport}>
          <p className="muted">We show what we found before anything is saved.</p>
          <label>Web address<input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://example.com" /></label>
          <details>
            <summary>Or paste the page’s HTML</summary>
            <label>HTML<textarea value={html} onChange={(event) => setHtml(event.target.value)} rows={8} /></label>
          </details>
          <div className="buttons">
            <button type="submit" disabled={pending}>{pending ? 'Reading…' : 'Read this page'}</button>
            {preview ? <button type="button" className="secondary" disabled={pending} onClick={applyImport}>Use these details</button> : null}
          </div>
        </form>
        </details>
      ) : null}
      {preview ? (
        <div>
          <h3>What we found</h3>
          <p><strong>{preview.name || 'No name found'}</strong></p>
          <p>{preview.intro}</p>
          {preview.hoursNotes.length > 0 ? <p className="muted">Hours: {preview.hoursNotes.join('; ')}</p> : null}
          {preview.locations.length > 0 ? <p className="muted">Locations: {preview.locations.map((location) => `${location.city}, ${location.region}`).join('; ')}</p> : null}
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
