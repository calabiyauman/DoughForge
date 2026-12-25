'use client'

import { FormEvent, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { KAY_AND_ROSE_PILOT_FIXTURE } from '@/lib/workspace/pilotFixture'
import { defaultHours } from '@/lib/workspace/validation'
import type { BakeryHours, BakeryTone, WorkspaceSnapshot } from '@/lib/workspace/types'

export function WorkspaceOnboardingForm({ initial }: { initial: WorkspaceSnapshot | null }) {
  const router = useRouter()
  const startingHours = useMemo(() => initial?.bakery.hours ?? defaultHours(), [initial])
  const [name, setName] = useState(initial?.bakery.name ?? '')
  const [timezone, setTimezone] = useState(initial?.bakery.timezone ?? 'America/New_York')
  const [tone, setTone] = useState<BakeryTone>(initial?.bakery.tone ?? 'Warm')
  const [primaryColor, setPrimaryColor] = useState(initial?.bakery.branding.primaryColor ?? '#354edb')
  const [hours, setHours] = useState<BakeryHours[]>(startingHours)
  const [locations, setLocations] = useState(
    initial?.locations.map((location) => ({ name: location.name, city: location.city, region: location.region })) ?? [
      { name: '', city: '', region: 'PA' },
    ]
  )
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  function applyPilotFixture() {
    setName(KAY_AND_ROSE_PILOT_FIXTURE.name)
    setTimezone(KAY_AND_ROSE_PILOT_FIXTURE.timezone)
    setTone(KAY_AND_ROSE_PILOT_FIXTURE.tone)
    setPrimaryColor(KAY_AND_ROSE_PILOT_FIXTURE.branding.primaryColor)
    setHours(KAY_AND_ROSE_PILOT_FIXTURE.hours)
    setLocations(KAY_AND_ROSE_PILOT_FIXTURE.locations)
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    const response = await fetch('/api/workspace/onboarding', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        timezone,
        tone,
        branding: { primaryColor },
        hours,
        locations,
      }),
    })
    const payload = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(payload.error || 'Could not save onboarding.')
      return
    }
    router.push('/workspace')
    router.refresh()
  }

  return (
    <form onSubmit={onSubmit}>
      <button type="button" className="secondary" onClick={applyPilotFixture}>Use Kay & Rose pilot fixture</button>
      <label>Bakery name<input value={name} onChange={(event) => setName(event.target.value)} required /></label>
      <label>Timezone<input value={timezone} onChange={(event) => setTimezone(event.target.value)} required /></label>
      <div className="row">
        <label>Tone
          <select value={tone} onChange={(event) => setTone(event.target.value as BakeryTone)}>
            <option>Warm</option>
            <option>Direct</option>
            <option>Playful</option>
          </select>
        </label>
        <label>Brand color<input value={primaryColor} onChange={(event) => setPrimaryColor(event.target.value)} required /></label>
      </div>
      {locations.map((location, index) => (
        <div className="row" key={index}>
          <label>Location name<input value={location.name} onChange={(event) => setLocations((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item))} required /></label>
          <label>City<input value={location.city} onChange={(event) => setLocations((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, city: event.target.value } : item))} required /></label>
          <label>Region<input value={location.region} onChange={(event) => setLocations((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, region: event.target.value } : item))} required /></label>
        </div>
      ))}
      {hours.map((entry, index) => (
        <div className="row" key={entry.day}>
          <label>{entry.day}<input type="checkbox" checked={!entry.closed} onChange={(event) => setHours((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, closed: !event.target.checked } : item))} /> Open</label>
          <label>Hours<input value={`${entry.open}-${entry.close}`} onChange={(event) => {
            const [open, close] = event.target.value.split('-')
            setHours((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, open: open || '', close: close || '' } : item))
          }} /></label>
        </div>
      ))}
      {error ? <p className="error">{error}</p> : null}
      <button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save bakery profile'}</button>
    </form>
  )
}
