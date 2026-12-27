'use client'

import { FormEvent, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { KAY_AND_ROSE_PILOT_FIXTURE } from '@/lib/workspace/pilotFixture'
import { typedCents, typedNumber } from '@/lib/workspace/typedNumber'
import { defaultHours } from '@/lib/workspace/validation'
import { preferences, stateCodes, usRegion } from '@/lib/trends/preferences'
import type { BakeryHours, BakeryTone, OnboardingInput, WorkspaceSnapshot } from '@/lib/workspace/types'

const STEPS = ['Bakery', 'Locations and hours', 'Goals and voice'] as const
const US_ZONES = [
  ['America/New_York', 'Eastern'], ['America/Chicago', 'Central'], ['America/Denver', 'Mountain'], ['America/Phoenix', 'Arizona'],
  ['America/Los_Angeles', 'Pacific'], ['America/Anchorage', 'Alaska'], ['Pacific/Honolulu', 'Hawaii'],
] as const
const ZONE_NAMES = new Map<string, string>(US_ZONES)

function locationForm(location?: OnboardingInput['locations'][number]) {
  return {
    id: location?.id, name: location?.name ?? '', city: location?.city ?? '', region: location?.region ?? '',
    zip: location?.events?.zip ?? '', miles: String(location?.events?.miles ?? 25),
    stretch: String(location?.events?.stretch ?? ''), enabled: location?.events?.enabled ?? false,
  }
}

export function WorkspaceOnboardingForm({ initial }: { initial: WorkspaceSnapshot | null }) {
  const router = useRouter()
  const startingHours = useMemo(() => initial?.bakery.hours ?? defaultHours(), [initial])
  const [step, setStep] = useState(0)
  const [name, setName] = useState(initial?.bakery.name ?? '')
  const [timezone, setTimezone] = useState(initial?.bakery.timezone ?? '')
  useEffect(() => {
    if (!initial) setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone)
  }, [initial])
  const [tone, setTone] = useState<BakeryTone>(initial?.bakery.tone ?? 'Warm')
  const [primaryColor, setPrimaryColor] = useState(initial?.bakery.branding.primaryColor ?? '#354edb')
  const [hours, setHours] = useState<BakeryHours[]>(startingHours)
  const [locations, setLocations] = useState(initial?.locations.map(locationForm) ?? [locationForm()])
  function changeLocation(index: number, patch: Partial<ReturnType<typeof locationForm>>) {
    setLocations(current => current.map((item, i) => i === index ? { ...item, ...patch } : item))
  }
  const [weeklyOrders, setWeeklyOrders] = useState(String(initial?.bakery.goals.weeklyOrders ?? 40))
  const [weeklyRevenue, setWeeklyRevenue] = useState(String(((initial?.bakery.goals.weeklyRevenueCents ?? 120000) / 100).toFixed(2)))
  const [voiceSample, setVoiceSample] = useState(initial?.bakery.voiceSample ?? '')
  const [defaultLeadTimeHours, setDefaultLeadTimeHours] = useState(String(initial?.bakery.defaultLeadTimeHours ?? 24))
  const [seedSampleCatalog, setSeedSampleCatalog] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  // The usual US zones, plus whichever one is saved or detected.
  const zones = useMemo(() => Array.from(new Set([...US_ZONES.map(([zone]) => zone), ...(timezone ? [timezone] : [])])), [timezone])
  function changeHours(index: number, patch: Partial<BakeryHours>) {
    setHours(current => current.map((item, i) => i === index ? { ...item, ...patch } : item))
  }

  function applyPilotFixture() {
    setName('Sample Bakery')
    setTimezone(KAY_AND_ROSE_PILOT_FIXTURE.timezone)
    setTone(KAY_AND_ROSE_PILOT_FIXTURE.tone)
    setPrimaryColor(KAY_AND_ROSE_PILOT_FIXTURE.branding.primaryColor)
    setHours(KAY_AND_ROSE_PILOT_FIXTURE.hours)
    setLocations(KAY_AND_ROSE_PILOT_FIXTURE.locations.map(locationForm))
    setWeeklyOrders(String(KAY_AND_ROSE_PILOT_FIXTURE.goals.weeklyOrders))
    setWeeklyRevenue(String((KAY_AND_ROSE_PILOT_FIXTURE.goals.weeklyRevenueCents / 100).toFixed(2)))
    setVoiceSample(KAY_AND_ROSE_PILOT_FIXTURE.voiceSample)
    setDefaultLeadTimeHours(String(KAY_AND_ROSE_PILOT_FIXTURE.defaultLeadTimeHours))
    setSeedSampleCatalog(false)
  }

  async function saveProfile() {
    const entries = locations.map(({ id, name, city, region, zip, miles, stretch, enabled }) => ({
      id, name, city, region,
      events: preferences({ zip, miles: Number(miles), stretch: stretch ? Number(stretch) : null, enabled }),
    }))
    if (entries.some(l => !l.events || (l.events.enabled && !usRegion(l.region)))) {
      setError('Check the state code, ZIP and travel limits. The optional maximum must exceed your usual distance.')
      setStep(1)
      return
    }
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
        locations: entries,
        goals: {
          weeklyOrders: typedNumber(weeklyOrders),
          weeklyRevenueCents: typedCents(weeklyRevenue),
        },
        voiceSample,
        defaultLeadTimeHours: typedNumber(defaultLeadTimeHours),
        seedSampleCatalog,
      }),
    })
    const payload = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(payload.error || 'Could not save onboarding.')
      return
    }
    router.push(entries.some(l => l.events?.enabled) ? '/workspace/trends' : '/workspace')
    router.refresh()
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (step < STEPS.length - 1) {
      setStep((current) => current + 1)
      return
    }
    await saveProfile()
  }

  return (
    <form onSubmit={onSubmit}>
      <div className="steps">
        {STEPS.map((label, index) => (
          <button key={label} type="button" className={index === step ? '' : 'secondary'} aria-current={index === step ? 'step' : undefined}
            disabled={!initial && index > step} onClick={() => setStep(index)}>
            {index + 1}. {label}
          </button>
        ))}
      </div>
      {step === 0 ? (
        <>
          <label>Bakery name<input value={name} onChange={(event) => setName(event.target.value)} required /></label>
          <label>Time zone
            <select value={timezone} onChange={(event) => setTimezone(event.target.value)} required>
              {timezone ? null : <option value="">Choose a time zone</option>}
              {zones.map(zone => <option key={zone} value={zone}>{ZONE_NAMES.get(zone) ?? zone.replace(/_/g, ' ')}</option>)}
            </select>
          </label>
          <div className="row">
            <label>Writing style
              <select value={tone} onChange={(event) => setTone(event.target.value as BakeryTone)}>
                <option>Warm</option>
                <option>Direct</option>
                <option>Playful</option>
              </select>
            </label>
            <label>Brand color<input type="color" value={primaryColor} onChange={(event) => setPrimaryColor(event.target.value)} required /></label>
          </div>
        </>
      ) : null}
      {step === 1 ? (
        <>
          <datalist id="us-states">{stateCodes.map(code => <option key={code} value={code} />)}</datalist>
          {locations.map((location, index) => (
            <fieldset key={location.id ?? index} className="card">
              <legend>Location {index + 1}</legend>
              <label>Location name<input value={location.name} placeholder="Main Street shop" onChange={e => changeLocation(index, { name: e.target.value })} required /></label>
              <div className="row">
                <label>City<input value={location.city} onChange={e => changeLocation(index, { city: e.target.value })} required /></label>
                <label>State code<input list="us-states" value={location.region} placeholder="PA" onChange={e => changeLocation(index, { region: e.target.value.toUpperCase() })} required /></label>
              </div>
              <label><input type="checkbox" checked={location.enabled} onChange={e => changeLocation(index, { enabled: e.target.checked })} /> Find events and weather near this location</label>
              {location.enabled ? (
                <>
                  <div className="row">
                    <label>ZIP code<input value={location.zip} pattern="[0-9]{5}" maxLength={5} inputMode="numeric" onChange={e => changeLocation(index, { zip: e.target.value })} required /></label>
                    <label>Miles you’ll usually travel, one way<input type="number" min={1} max={200} value={location.miles} onChange={e => changeLocation(index, { miles: e.target.value })} required /></label>
                  </div>
                  <details open={!!location.stretch}>
                    <summary>More options</summary>
                    <label>Most miles for a standout event (optional)<input type="number" min={Number(location.miles) + 1} max={200} placeholder="No extra travel" value={location.stretch} onChange={e => changeLocation(index, { stretch: e.target.value })} /></label>
                  </details>
                  <small>Your ZIP and travel settings are private. We look up the ZIP with Suumer and Zippopotam.us, and send a rounded ZIP center to the National Weather Service. Public area listings can refresh monthly for 90 days after use. No bakery name or street address is sent.</small>
                </>
              ) : null}
            </fieldset>
          ))}
          {locations.length < 8 ? (
            <button type="button" className="secondary" onClick={() => setLocations((current) => [...current, locationForm()])}>
              Add another location
            </button>
          ) : null}
          <fieldset className="card hours">
            <legend>Opening hours</legend>
            {hours.map((entry, index) => (
              <div key={entry.day}>
                <label><input type="checkbox" checked={!entry.closed} onChange={event => changeHours(index, event.target.checked
                  ? { closed: false, open: entry.open || '07:00', close: entry.close || '15:00' } : { closed: true })} /> <span className="day">{entry.day}</span></label>
                {entry.closed ? <span className="muted">Closed</span> : (
                  <span>
                    <input type="time" aria-label={`${entry.day} opens`} value={entry.open} onChange={event => changeHours(index, { open: event.target.value })} required />
                    <span className="muted">to</span>
                    <input type="time" aria-label={`${entry.day} closes`} value={entry.close} onChange={event => changeHours(index, { close: event.target.value })} required />
                  </span>
                )}
              </div>
            ))}
          </fieldset>
        </>
      ) : null}
      {step === 2 ? (
        <>
          <div className="row">
            <label>Orders you’d like each week<input inputMode="numeric" value={weeklyOrders} onChange={(event) => setWeeklyOrders(event.target.value)} /></label>
            <label>Sales you’d like each week ($)<input inputMode="decimal" value={weeklyRevenue} onChange={(event) => setWeeklyRevenue(event.target.value)} /></label>
          </div>
          <label>Hours of notice you need for an order<input inputMode="numeric" value={defaultLeadTimeHours} onChange={(event) => setDefaultLeadTimeHours(event.target.value)} /></label>
          <label>A few sentences that sound like your bakery (optional)<textarea value={voiceSample} placeholder="Paste a post or a note to customers you liked." onChange={(event) => setVoiceSample(event.target.value)} rows={3} /></label>
          <details>
            <summary>More options</summary>
            <label>
              <input type="checkbox" checked={seedSampleCatalog} onChange={(event) => setSeedSampleCatalog(event.target.checked)} />
              {' '}Add sample products if I have none yet. Customers will see them in my shop.
            </label>
          </details>
        </>
      ) : null}
      {error ? <p className="error" role="alert">{error}</p> : null}
      <div className="row">
        {step > 0 ? <button type="button" className="secondary" onClick={() => setStep((current) => current - 1)}>Back</button> : <span />}
        <button type="submit" disabled={pending}>
          {step < STEPS.length - 1 ? 'Continue' : pending ? 'Saving…' : 'Save bakery profile'}
        </button>
      </div>
      {!initial && step === 0 ? <button type="button" className="secondary" onClick={applyPilotFixture}>Just looking? Fill in a sample bakery</button> : null}
    </form>
  )
}
