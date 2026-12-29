'use client'

import { useState } from 'react'
import { findFrom, findInPaste, hasFind, type OnboardingFind } from '@/lib/workspace/onboardingImport'

type Source = 'google' | 'facebook' | 'website'
const PASTES: [Exclude<Source, 'website'>, string][] = [['google', 'Paste from Google'], ['facebook', 'Paste from Facebook']]
const HOW: Record<Exclude<Source, 'website'>, string> = {
  google: 'Open your bakery on Google Maps, expand the hours, then copy the name, address and hours and paste them here.',
  facebook: 'Open your bakery’s Facebook Page, go to About, then copy your details and hours and paste them here.',
}

type Part = 'name' | 'place' | 'hours' | 'about' | 'details'

export function OnboardingImport({ onUse, website = true }: { onUse: (found: Partial<OnboardingFind>) => void; website?: boolean }) {
  const start: Source | null = website ? 'website' : null
  const [source, setSource] = useState<Source | null>(start)
  const [text, setText] = useState('')
  const [address, setAddress] = useState('')
  const [found, setFound] = useState<OnboardingFind | null>(null)
  const [chosen, setChosen] = useState<Set<Part>>(new Set())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [used, setUsed] = useState('')

  function pick(next: Source | null) {
    setSource(next)
    setFound(null)
    setError('')
    setUsed('')
  }

  function review(result: OnboardingFind) {
    if (!hasFind(result)) {
      setError(result.notes[0] ?? (source === 'website'
        ? 'We couldn’t find your details on that website. You can fill them in yourself.'
        : 'We couldn’t find a name, address or hours there. Try copying more of the listing.'))
      return
    }
    const parts: Part[] = []
    if (result.name) parts.push('name')
    if (result.place) parts.push('place')
    if (result.hours) parts.push('hours')
    if (result.about) parts.push('about')
    if (Object.keys(result.details).length) parts.push('details')
    setChosen(new Set(parts))
    setFound(result)
  }

  async function read() {
    if (!source || busy) return
    setError('')
    setFound(null)
    if (source !== 'website') {
      try {
        review(findInPaste(text, source))
      } catch (problem) {
        setError(problem instanceof Error ? problem.message : 'Paste your business details first.')
      }
      return
    }
    if (!address.trim()) return
    setBusy(true)
    const response = await fetch('/api/workspace/onboarding/import', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ address, ownSite: true }),
    }).catch(() => null)
    const result = await response?.json().catch(() => null)
    setBusy(false)
    const choice = result?.choices?.[0]
    if (!response?.ok || !choice) {
      const message: string = result?.error || 'We couldn’t read your website. Check your connection and try again.'
      setError(message.replace('or use “Other ways to import”', 'or paste your details').replace('Use “Other ways to import” instead', 'Paste your details instead'))
      return
    }
    review(findFrom(choice.found, choice.notes))
  }

  function toggle(part: Part) {
    setChosen(current => {
      const next = new Set(current)
      if (next.has(part)) next.delete(part)
      else next.add(part)
      return next
    })
  }

  function apply() {
    if (!found) return
    onUse({
      ...(chosen.has('name') && { name: found.name }),
      ...(chosen.has('place') && { place: found.place }),
      ...(chosen.has('hours') && { hours: found.hours }),
      ...(chosen.has('about') && { about: found.about }),
      ...(chosen.has('details') && { details: found.details }),
    })
    setFound(null)
    setSource(start)
    setText('')
    setUsed('Your details are filled in. Check them on the next screens.')
  }

  const rows: [Part, string, string][] = found ? ([
    ['name', 'Bakery name', found.name],
    ['place', 'Location', found.place ? `${found.place.city}, ${found.place.region}${found.place.zip ? ` ${found.place.zip}` : ''}` : ''],
    ['hours', 'Opening hours', found.hoursText.replace(/\n/g, ' · ')],
    ['about', 'About your bakery', found.about],
    ['details', 'Contact details and links', Object.values(found.details).join(' · ')],
  ] as [Part, string, string][]).filter(([, , value]) => value) : []

  return (
    <section className="setup-panel" aria-labelledby="import-title">
      <h3 id="import-title">{website ? 'Import from your website' : 'Fill this in from your listing'}</h3>
      <p>{website
        ? 'We read your website and fill in your name, location, hours and contact details. You’ll check them first.'
        : 'Bring in your details from Google or Facebook. You’ll check them before anything is filled in.'}</p>
      {found ? null : source === 'website' ? (
        <>
          <label>Your website address
            <input inputMode="url" autoComplete="url" placeholder="www.yourbakery.com" value={address} disabled={busy} onChange={event => setAddress(event.target.value)}
              onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); void read() } }} />
          </label>
          <small className="muted">By importing, you confirm this is your own bakery’s website.</small>
        </>
      ) : source ? (
        <label>{HOW[source]}
          <textarea rows={5} value={text} maxLength={20000} onChange={event => setText(event.target.value)}
            placeholder={'Harbor Loaf Bakery\n12 Main St, Millford, MN 55000\nMonday 7 AM–3 PM\nTuesday 7 AM–3 PM'} />
        </label>
      ) : null}
      {source && !found ? (
        <div className="buttons">
          <button type="button" disabled={busy || !(source === 'website' ? address : text).trim()} onClick={() => void read()}>
            {busy ? 'Reading your website…' : source === 'website' ? 'Import from website' : 'Find my details'}
          </button>
          {source !== 'website' ? <button type="button" className="secondary" disabled={busy} onClick={() => pick(start)}>{website ? 'Back to website' : 'Cancel'}</button> : null}
        </div>
      ) : null}
      {busy ? <p role="status" className="muted">This can take up to half a minute.</p> : null}
      {error ? <p className="error" role="alert">{error}</p> : null}
      {found ? (
        <div className="setup-panel" role="group" aria-label="Details we found">
          <h3>Check what we found</h3>
          {rows.map(([part, label, value]) => (
            <label key={part} className="agree">
              <input type="checkbox" checked={chosen.has(part)} onChange={() => toggle(part)} />
              <span><strong>{label}:</strong> {value}</span>
            </label>
          ))}
          {found.notes.map(note => <p key={note} className="muted">{note}</p>)}
          <div className="buttons">
            <button type="button" disabled={!chosen.size} onClick={apply}>Use these details</button>
            <button type="button" className="secondary" onClick={() => setFound(null)}>Go back</button>
          </div>
        </div>
      ) : null}
      {used ? <p className="ok" role="status">{used}</p> : null}
      {found || busy ? null : (
        <div className="choices" role="group" aria-label="Other ways to bring in your details">
          {PASTES.map(([value, label]) => (
            <button key={value} type="button" className="secondary" aria-pressed={source === value} onClick={() => pick(source === value ? start : value)}>{label}</button>
          ))}
        </div>
      )}
    </section>
  )
}
