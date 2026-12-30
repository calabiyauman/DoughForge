'use client'

import { FormEvent, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { copyHours, type CopyTarget, type OnboardingFind } from '@/lib/workspace/onboardingImport'
import { GOAL_PRESETS, goalSummary, NOTICE_PRESETS, SPECIALTIES, TONE_EXAMPLES, voiceDraft } from '@/lib/workspace/onboardingVoice'
import { SAMPLE_ONBOARDING } from '@/lib/workspace/sampleOnboarding'
import { setupHref } from '@/lib/workspace/setupGuide'
import { typedCents, typedNumber } from '@/lib/workspace/typedNumber'
import { defaultHours } from '@/lib/workspace/validation'
import { preferences, stateCodes, usRegion } from '@/lib/trends/preferences'
import { BAKERY_TONES, type BakeryHours, type BakeryTone, type OnboardingInput, type Weekday, type WorkspaceSnapshot } from '@/lib/workspace/types'
import { AddressField } from '@/components/google-places/AddressField'
import { GoogleListing } from '@/components/google-places/GoogleListing'
import type { StreetAddress } from '@/lib/google-places/types'
import { OnboardingImport } from './OnboardingImport'

const STEPS = ['Bakery', 'Locations and hours', 'Goals and voice'] as const
const US_ZONES = [
  ['America/New_York', 'Eastern'], ['America/Chicago', 'Central'], ['America/Denver', 'Mountain'], ['America/Phoenix', 'Arizona'],
  ['America/Los_Angeles', 'Pacific'], ['America/Anchorage', 'Alaska'], ['Pacific/Honolulu', 'Hawaii'],
] as const
const ZONE_NAMES = new Map<string, string>(US_ZONES)
const dayName = (day: Weekday) => day[0].toUpperCase() + day.slice(1)

function locationForm(location?: OnboardingInput['locations'][number]) {
  return {
    id: location?.id, name: location?.name ?? '', city: location?.city ?? '', region: location?.region ?? '',
    zip: location?.events?.zip ?? '', miles: String(location?.events?.miles ?? 25),
    stretch: String(location?.events?.stretch ?? ''), enabled: location?.events?.enabled ?? false,
  }
}

export function WorkspaceOnboardingForm({ initial, invitedName = '', places = false, websiteImport = true }: {
  initial: WorkspaceSnapshot | null; invitedName?: string; places?: boolean; websiteImport?: boolean
}) {
  const withPlaces = places && !initial
  // New bakeries bring in what they already have before filling in forms.
  const [starting, setStarting] = useState(!initial)
  const [imported, setImported] = useState(false)
  const router = useRouter()
  const startingHours = useMemo(() => initial?.bakery.hours ?? defaultHours(), [initial])
  const [step, setStep] = useState(0)
  const [name, setName] = useState(initial?.bakery.name ?? invitedName)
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
  const [specialties, setSpecialties] = useState<string[]>([])
  const [details, setDetails] = useState<Record<string, string>>({})
  const [placeId, setPlaceId] = useState('')
  function chooseAddress({ address, city, region, zip }: StreetAddress) {
    setDetails(current => ({ ...current, address }))
    const state = usRegion(region)
    setLocations(current => current.map((item, i) => i === 0 ? {
      ...item, name: item.name || city, city: city || item.city, region: state || item.region,
      zip: /^\d{5}$/.test(zip) ? zip : item.zip,
    } : item))
  }
  const [copyFrom, setCopyFrom] = useState<Weekday>('monday')
  const [copyTo, setCopyTo] = useState<CopyTarget>('open')
  const [copied, setCopied] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  // The usual US zones, plus whichever one is saved or detected.
  const zones = useMemo(() => Array.from(new Set([...US_ZONES.map(([zone]) => zone), ...(timezone ? [timezone] : [])])), [timezone])
  function changeHours(index: number, patch: Partial<BakeryHours>) {
    setHours(current => current.map((item, i) => i === index ? { ...item, ...patch } : item))
    setCopied('')
  }

  const openDays = hours.filter(({ closed }) => !closed)
  const source = openDays.find(({ day }) => day === copyFrom) ?? openDays[0]
  function applyCopy() {
    if (!source) return
    setHours(current => copyHours(current, source.day, copyTo))
    setCopied(`Copied ${dayName(source.day)}’s hours.`)
  }

  function leaveStart() {
    setStarting(false)
    window.scrollTo({ top: 0 })
  }

  function useFound(found: Partial<OnboardingFind>) {
    setImported(true)
    if (!withPlaces) leaveStart()
    if (found.name) setName(found.name)
    if (found.hours) setHours(found.hours)
    if (found.place) {
      const { city, region, zip } = found.place
      setLocations(current => current.map((item, i) => i === 0 ? { ...item, name: item.name || city, city, region, zip: zip || item.zip } : item))
    }
    if (found.about) {
      setVoiceSample(current => current || found.about || '')
      setDetails(current => ({ ...current, about: found.about ?? '' }))
    }
    if (found.details) setDetails(current => ({ ...current, ...found.details }))
  }

  function toggleSpecialty(item: string) {
    setSpecialties(current => current.includes(item) ? current.filter(entry => entry !== item) : [...current, item])
  }

  function applySample() {
    setName(SAMPLE_ONBOARDING.name)
    setTimezone(SAMPLE_ONBOARDING.timezone)
    setTone(SAMPLE_ONBOARDING.tone)
    setPrimaryColor(SAMPLE_ONBOARDING.branding.primaryColor)
    setHours(SAMPLE_ONBOARDING.hours)
    setLocations(SAMPLE_ONBOARDING.locations.map(locationForm))
    setWeeklyOrders(String(SAMPLE_ONBOARDING.goals.weeklyOrders))
    setWeeklyRevenue(String((SAMPLE_ONBOARDING.goals.weeklyRevenueCents / 100).toFixed(2)))
    setVoiceSample(SAMPLE_ONBOARDING.voiceSample)
    setDefaultLeadTimeHours(String(SAMPLE_ONBOARDING.defaultLeadTimeHours))
    setSeedSampleCatalog(false)
    setStarting(false)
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
        ...(!initial && { details, specialties }),
        ...(withPlaces && placeId && { googlePlaceId: placeId }),
      }),
    })
    const payload = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(payload.error || 'Could not save onboarding.')
      return
    }
    // A new bakery goes through the setup guide before the assistant.
    if (!initial) {
      window.location.assign(typeof payload.next === 'string' && payload.next.startsWith('/workspace/') ? payload.next : setupHref('details'))
      return
    }
    router.push(entries.some(l => l.events?.enabled) ? '/workspace/trends' : '/workspace')
    router.refresh()
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (starting) return
    if (step < STEPS.length - 1) {
      setStep((current) => current + 1)
      return
    }
    await saveProfile()
  }

  const summary = goalSummary(Number(weeklyOrders), Number(weeklyRevenue), openDays.length)

  return (
    <form onSubmit={onSubmit}>
      {initial ? null : (
        <div className="setup-start" hidden={!starting}>
          <div>
            <h2>Start with what you already have</h2>
            <p>Bring in your bakery’s details now, and we’ll fill in the next steps for you.</p>
          </div>
          <OnboardingImport onUse={useFound} website={websiteImport} />
          {withPlaces ? (
            <div className="setup-panel">
              <GoogleListing value={placeId} search={name} onChange={setPlaceId} />
            </div>
          ) : null}
          <div className="buttons">
            <button type="button" className={imported || placeId ? undefined : 'secondary'} onClick={leaveStart}>{imported || placeId ? 'Continue to setup' : 'I’ll fill it in myself'}</button>
          </div>
          <button type="button" className="secondary" onClick={applySample}>Just looking? Fill in a sample bakery</button>
        </div>
      )}
      {starting ? null : <>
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
            {initial ? null : (
              <div className="buttons setup-back">
                {imported ? <p className="ok" role="status">We filled in what we found. Check each step.</p> : null}
                <button type="button" className="secondary" onClick={() => setStarting(true)}>{imported ? 'Import again' : 'Import my details instead'}</button>
              </div>
            )}
            <label>Bakery name<input value={name} onChange={(event) => setName(event.target.value)} required /></label>
            {!initial && invitedName && name === invitedName ? <small className="muted">Filled in from what you told us earlier.</small> : null}
            <div className="row">
              <label>Time zone
                <select value={timezone} onChange={(event) => setTimezone(event.target.value)} required>
                  {timezone ? null : <option value="">Choose a time zone</option>}
                  {zones.map(zone => <option key={zone} value={zone}>{ZONE_NAMES.get(zone) ?? zone.replace(/_/g, ' ')}</option>)}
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
                {withPlaces && index === 0 ? (
                  <AddressField label="Street address (optional)" value={details.address ?? ''} hint="Pick your address to fill in the city and state. Leave out a private home address."
                    onChange={address => setDetails(current => ({ ...current, address }))} onChoose={chooseAddress} />
                ) : null}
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
              {source ? (
                <section className="copy-hours" aria-label="Copy hours">
                  <div>
                    <label>Copy hours from
                      <select value={source.day} onChange={event => setCopyFrom(event.target.value as Weekday)}>
                        {openDays.map(({ day }) => <option key={day} value={day}>{dayName(day)}</option>)}
                      </select>
                    </label>
                    <label>To
                      <select value={copyTo} onChange={event => setCopyTo(event.target.value as CopyTarget)}>
                        <option value="open">All open days</option>
                        <option value="weekdays">Monday to Friday</option>
                        <option value="weekend">Saturday and Sunday</option>
                        <option value="all">Every day</option>
                        {hours.map(({ day }) => <option key={day} value={day}>{dayName(day)}</option>)}
                      </select>
                    </label>
                  </div>
                  <div className="buttons">
                    <button type="button" className="secondary" onClick={applyCopy}>Copy hours</button>
                  </div>
                  {copied ? <p className="ok" role="status">{copied}</p> : null}
                </section>
              ) : null}
            </fieldset>
          </>
        ) : null}
        {step === 2 ? (
          <>
            <section className="setup-panel" aria-labelledby="goals-title">
              <h3 id="goals-title">Your weekly goals</h3>
              <p>Pick a starting point close to your bakery, then adjust it. Reports compare your sales with these goals.</p>
              <div className="choices" role="group" aria-label="Goal starting points">
                {GOAL_PRESETS.map(preset => (
                  <button key={preset.label} type="button" className="secondary"
                    aria-pressed={Number(weeklyOrders) === preset.orders && Number(weeklyRevenue) === preset.sales}
                    onClick={() => { setWeeklyOrders(String(preset.orders)); setWeeklyRevenue(preset.sales.toFixed(2)) }}>{preset.label}</button>
                ))}
              </div>
              <div className="row">
                <label>Orders you’d like each week<input inputMode="numeric" value={weeklyOrders} onChange={(event) => setWeeklyOrders(event.target.value)} /></label>
                <label>Sales you’d like each week ($)<input inputMode="decimal" value={weeklyRevenue} onChange={(event) => setWeeklyRevenue(event.target.value)} /></label>
              </div>
              {summary ? <p role="status">{summary}</p> : null}
            </section>
            <section className="setup-panel" aria-labelledby="notice-title">
              <h3 id="notice-title">Order notice</h3>
              <p>How far ahead customers should order. This also decides when we suggest posting.</p>
              <div className="choices" role="group" aria-label="Notice choices">
                {NOTICE_PRESETS.map(preset => (
                  <button key={preset.label} type="button" className="secondary" aria-pressed={Number(defaultLeadTimeHours) === preset.hours}
                    onClick={() => setDefaultLeadTimeHours(String(preset.hours))}>{preset.label}</button>
                ))}
              </div>
              <label>Hours of notice you need for an order<input inputMode="numeric" value={defaultLeadTimeHours} onChange={(event) => setDefaultLeadTimeHours(event.target.value)} /></label>
            </section>
            <section className="setup-panel" aria-labelledby="voice-title">
              <h3 id="voice-title">Your bakery’s voice</h3>
              <p>We use this when we write posts and emails for you.</p>
              <div className="tones" role="group" aria-label="Writing style">
                {BAKERY_TONES.map(option => (
                  <button key={option} type="button" className="secondary" aria-pressed={tone === option} onClick={() => setTone(option)}>
                    {option}<small>{TONE_EXAMPLES[option]}</small>
                  </button>
                ))}
              </div>
              {initial ? null : (
                <>
                  <p><strong>What are you known for?</strong> Choose any that fit.</p>
                  <div className="choices" role="group" aria-label="Specialties">
                    {SPECIALTIES.map(item => (
                      <button key={item} type="button" className="secondary" aria-pressed={specialties.includes(item)} onClick={() => toggleSpecialty(item)}>{item}</button>
                    ))}
                  </div>
                </>
              )}
              <label>A few sentences that sound like your bakery (optional)<textarea value={voiceSample} maxLength={500} placeholder="Paste a post or a note to customers you liked." onChange={(event) => setVoiceSample(event.target.value)} rows={4} /></label>
              <div className="buttons">
                <button type="button" className="secondary" onClick={() => setVoiceSample(voiceDraft(tone, name, locations[0]?.city ?? '', specialties))}>
                  {voiceSample ? 'Replace with an example' : 'Write an example for me'}
                </button>
              </div>
              <small className="muted">{voiceSample.length} of 500 characters</small>
            </section>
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
            {step < STEPS.length - 1 ? 'Continue' : pending ? 'Saving…' : initial ? 'Save bakery profile' : 'Save and continue setup'}
          </button>
        </div>
      </>}
    </form>
  )
}
