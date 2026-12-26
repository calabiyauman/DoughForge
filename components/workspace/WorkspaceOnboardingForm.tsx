'use client'

import { FormEvent, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { KAY_AND_ROSE_PILOT_FIXTURE } from '@/lib/workspace/pilotFixture'
import { defaultHours } from '@/lib/workspace/validation'
import type { BakeryHours, BakeryTone, WorkspaceSnapshot } from '@/lib/workspace/types'

const STEPS = ['Bakery', 'Locations and hours', 'Goals and voice'] as const

export function WorkspaceOnboardingForm({ initial }: { initial: WorkspaceSnapshot | null }) {
  const router = useRouter()
  const startingHours = useMemo(() => initial?.bakery.hours ?? defaultHours(), [initial])
  const [step, setStep] = useState(0)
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
  const [weeklyOrders, setWeeklyOrders] = useState(String(initial?.bakery.goals.weeklyOrders ?? 40))
  const [weeklyRevenue, setWeeklyRevenue] = useState(String(((initial?.bakery.goals.weeklyRevenueCents ?? 120000) / 100).toFixed(2)))
  const [voiceSample, setVoiceSample] = useState(initial?.bakery.voiceSample ?? '')
  const [defaultLeadTimeHours, setDefaultLeadTimeHours] = useState(String(initial?.bakery.defaultLeadTimeHours ?? 24))
  const [seedSampleCatalog, setSeedSampleCatalog] = useState((initial?.catalog.length ?? 0) === 0)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  const checklist = [
    { label: 'Bakery name and timezone', done: Boolean(name.trim() && timezone.trim()) },
    { label: 'At least one location', done: locations.some((location) => location.name && location.city && location.region) },
    { label: 'Weekly goals and lead time', done: Boolean(weeklyOrders && defaultLeadTimeHours) },
  ]

  function applyPilotFixture() {
    setName(KAY_AND_ROSE_PILOT_FIXTURE.name)
    setTimezone(KAY_AND_ROSE_PILOT_FIXTURE.timezone)
    setTone(KAY_AND_ROSE_PILOT_FIXTURE.tone)
    setPrimaryColor(KAY_AND_ROSE_PILOT_FIXTURE.branding.primaryColor)
    setHours(KAY_AND_ROSE_PILOT_FIXTURE.hours)
    setLocations(KAY_AND_ROSE_PILOT_FIXTURE.locations)
    setWeeklyOrders(String(KAY_AND_ROSE_PILOT_FIXTURE.goals.weeklyOrders))
    setWeeklyRevenue(String((KAY_AND_ROSE_PILOT_FIXTURE.goals.weeklyRevenueCents / 100).toFixed(2)))
    setVoiceSample(KAY_AND_ROSE_PILOT_FIXTURE.voiceSample)
    setDefaultLeadTimeHours(String(KAY_AND_ROSE_PILOT_FIXTURE.defaultLeadTimeHours))
    setSeedSampleCatalog(true)
  }

  async function saveProfile() {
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
        goals: {
          weeklyOrders: Number(weeklyOrders),
          weeklyRevenueCents: Math.round(Number(weeklyRevenue) * 100),
        },
        voiceSample,
        defaultLeadTimeHours: Number(defaultLeadTimeHours),
        seedSampleCatalog,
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
      <p className="muted">Most bakeries can finish these three steps in under 15 minutes. The Kay & Rose fixture fills sample values only.</p>
      <div className="steps">
        {STEPS.map((label, index) => (
          <button key={label} type="button" className={index === step ? '' : 'secondary'} onClick={() => setStep(index)}>
            {index + 1}. {label}
          </button>
        ))}
      </div>
      <ul className="checklist">
        {checklist.map((item) => (
          <li key={item.label}>{item.done ? 'Ready' : 'Needed'} · {item.label}</li>
        ))}
      </ul>
      <button type="button" className="secondary" onClick={applyPilotFixture}>Use Kay & Rose pilot fixture</button>
      {step === 0 ? (
        <>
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
        </>
      ) : null}
      {step === 1 ? (
        <>
          {locations.map((location, index) => (
            <div className="row" key={index}>
              <label>Location name<input value={location.name} onChange={(event) => setLocations((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item))} required /></label>
              <label>City<input value={location.city} onChange={(event) => setLocations((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, city: event.target.value } : item))} required /></label>
              <label>Region<input value={location.region} onChange={(event) => setLocations((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, region: event.target.value } : item))} required /></label>
            </div>
          ))}
          {locations.length < 8 ? (
            <button type="button" className="secondary" onClick={() => setLocations((current) => [...current, { name: '', city: '', region: 'PA' }])}>
              Add another location
            </button>
          ) : null}
          {hours.map((entry, index) => (
            <div className="row" key={entry.day}>
              <label>{entry.day}<input type="checkbox" checked={!entry.closed} onChange={(event) => setHours((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, closed: !event.target.checked } : item))} /> Open</label>
              <label>Hours<input value={`${entry.open}-${entry.close}`} onChange={(event) => {
                const [open, close] = event.target.value.split('-')
                setHours((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, open: open || '', close: close || '' } : item))
              }} /></label>
            </div>
          ))}
        </>
      ) : null}
      {step === 2 ? (
        <>
          <div className="row">
            <label>Weekly order goal<input value={weeklyOrders} onChange={(event) => setWeeklyOrders(event.target.value)} /></label>
            <label>Weekly revenue goal<input value={weeklyRevenue} onChange={(event) => setWeeklyRevenue(event.target.value)} /></label>
          </div>
          <label>Default lead time hours<input value={defaultLeadTimeHours} onChange={(event) => setDefaultLeadTimeHours(event.target.value)} /></label>
          <label>Voice sample<textarea value={voiceSample} onChange={(event) => setVoiceSample(event.target.value)} rows={3} /></label>
          <label>
            <input type="checkbox" checked={seedSampleCatalog} onChange={(event) => setSeedSampleCatalog(event.target.checked)} />
            Add sample catalog items if this bakery has none yet
          </label>
        </>
      ) : null}
      {error ? <p className="error">{error}</p> : null}
      <div className="row">
        {step > 0 ? <button type="button" className="secondary" onClick={() => setStep((current) => current - 1)}>Back</button> : <span />}
        <button type="submit" disabled={pending}>
          {step < STEPS.length - 1 ? 'Continue' : pending ? 'Saving…' : 'Save bakery profile'}
        </button>
      </div>
    </form>
  )
}
