'use client'

import { useEffect, useState } from 'react'
import { useSpecialtyTopics } from '@/components/bakery-specialties/BakerySpecialties'
import { HolidayMomentum } from '@/components/trends/HolidayMomentum'
import { addCalendarDays } from '@/lib/trends/dates'
import type { LocalPlan } from '@/lib/trends/localPlan'
import type { holidayReport } from '@/lib/trends/momentumApi'
import type { Opportunity } from '@/lib/trends/recommendEvents'
import type { PublicLocation } from '@/lib/workspace/types'

type Plan = LocalPlan & { selected: string; locations: PublicLocation[] }
type Holiday = Plan['calendar']['events'][number]
type Report = Awaited<ReturnType<typeof holidayReport>>

const dateLabel = (date: string) => new Date(`${date}T12:00Z`).toLocaleDateString('en-US', {
  timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric',
})
const external = { target: '_blank', rel: 'noopener noreferrer' }

function Readings({ holiday, region }: { holiday: Holiday; region: string }) {
  const [report, setReport] = useState<Report | null>()
  const specialties = useSpecialtyTopics(report?.rows)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setReport(undefined)
    fetch(`/api/trends/planner?holiday=${encodeURIComponent(holiday.id)}`, { signal: controller.signal, credentials: 'omit' })
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (!controller.signal.aborted) setReport(data) })
      .catch(() => { if (!controller.signal.aborted) setReport(null) })
    return () => controller.abort()
  }, [holiday.id, attempt])
  return <>
    <p>Plan from {dateLabel(holiday.planFrom)} · Holiday {dateLabel(holiday.date)}</p>
    {report === undefined ? <p role="status">Loading holiday readings…</p> : <>
      {!report?.complete && <div>Some readings unavailable. <button className="secondary" onClick={() => retry(attempt + 1)}>Retry readings</button></div>}
      {specialties.controls}
      {report && <HolidayMomentum rows={specialties.rows} region={region} />}
      {report && specialties.rows.map(row => <div className="reading" key={row.article}>
        <strong><a {...external} href={'https://pageviews.wmcloud.org/?project=en.wikipedia.org&agent=user&pages=' + encodeURIComponent(row.article)}>{row.name} ↗</a></strong>
        {row.values.map((value, index) => <div key={index}>
          <small>{index === 0 ? 'Now · ' : ''}{dateLabel(report.windows[index].end)}</small>
          {value?.now != null ? <b>{value.now.toLocaleString('en-US')} · {value.change == null ? 'No baseline' : `${value.change > 0 ? '+' : ''}${value.change}%`}</b> : 'Unavailable'}
        </div>)}
      </div>)}
    </>}
    <a {...external} href={`https://trends.google.com/trends/explore?geo=US${region ? '-' + region : ''}&q=${encodeURIComponent(holiday.name)}`}>Explore {holiday.name} on Google Trends · {region || 'US'} ↗</a>
  </>
}

function EventGroup({ title, items, offset, today, id }: { title: string; items: Opportunity[]; offset: number; today: string; id?: string }) {
  return <section className="card" id={id}>
    <h2>{title}</h2>
    {!items.length && <p>No matches in this sample. Check again next month or adjust your limits.</p>}
    {items.map((item, index) => <details id={`event-${offset + index}`} key={offset + index} open={index === 0}>
      <summary><b>{item.name}</b> · ~{item.miles.toFixed(1)} mi
        <small>{item.status} · {item.start ? dateLabel(item.start) : '2027 dates pending'}{item.end && item.start !== item.end && ` – ${dateLabel(item.end)}`} · {item.place}</small>
        <span>{item.why}</span>
      </summary>
      {item.milestones.map(m => <p key={m.date}><b>{m.label}: {dateLabel(m.date)}{m.date < today && ' (passed)'}</b></p>)}
      <p><b>{item.fee}</b></p><p>{item.note}</p>
      <div className="actions">{item.links.map(([label, url]) => <a key={url} {...external} href={url}>{label} ↗</a>)}</div>
    </details>)}
  </section>
}

function Calendar({ plan }: { plan: Plan }) {
  const { calendar: { today, events, end, timezone }, area } = plan
  const [anchor, setAnchor] = useState(today)
  const [week, setWeek] = useState(false)
  const [picked, setPicked] = useState('')
  const date = new Date(`${anchor}T12:00Z`)
  const start = week ? addCalendarDays(anchor, -((date.getUTCDay() + 6) % 7)) : anchor.slice(0, 8) + '01'
  const next = week ? addCalendarDays(start, 7) : addCalendarDays(start, 32).slice(0, 8) + '01'
  const title = week ? `${dateLabel(start)} – ${dateLabel(addCalendarDays(next, -1))}` :
    date.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  const chosen = events.find(h => h.date === picked) ?? events.find(h => h.date >= start)
  function move(day: string) {
    setAnchor(day < today ? today : day)
    setPicked('')
  }
  const agenda = events.flatMap(h => [
    { date: h.planFrom < today ? today : h.planFrom, text: `${h.planFrom < today ? 'Planning underway' : 'Start planning'} · ${h.name}`, holiday: h.date },
    { date: h.date, text: `Holiday · ${h.name}`, holiday: h.date },
  ])
  const eventsInRange = area ? [...area.near, ...area.stretch] : []
  const actions = eventsInRange.flatMap((event, index) => event.milestones
    .filter(m => m.date >= today && event.status === 'Apply now')
    .map(m => ({ ...m, index, event: event.name }))).sort((a, b) => a.date.localeCompare(b.date))
  const entries = [
    ...agenda,
    ...eventsInRange.flatMap((event, index) => [
      ...event.milestones.map(m => ({ date: m.date, text: `${m.label} · ${event.name}`, index })),
      ...(event.start ? [{ date: event.start, text: `Event · ${event.name}`, index }] : []),
    ]),
  ].filter(e => e.date >= start && e.date < next).sort((a, b) => a.date.localeCompare(b.date))
  return <>
    <section className="card">
      <div className="actions">
        <h2 aria-live="polite">{title}</h2>
        <button aria-pressed={!week} onClick={() => setWeek(false)}>Month</button>
        <button aria-pressed={week} onClick={() => setWeek(true)}>Week</button>
        <button className="secondary" disabled={start <= today} onClick={() => move(addCalendarDays(start, -1))}>Previous</button>
        <button className="secondary" onClick={() => move(today)}>Today</button>
        <button className="secondary" disabled={next > end} onClick={() => move(next)}>Next</button>
      </div>
      <small>{timezone}{area && !area.inferredZone && ' · profile timezone fallback'} · Event dates use venue time</small>
      {actions[0] && <a href={`#event-${actions[0].index}`} onClick={() => document.querySelector(`#event-${actions[0].index}`)?.setAttribute('open', '')}>
        Next cutoff · {dateLabel(actions[0].date)} · {actions[0].label} · {actions[0].event} ↓
      </a>}
      {entries.map((entry, i) => <div className="agenda" key={i}>
        <time>{dateLabel(entry.date)}{entry.date < today ? ' · passed' : ''}</time>
        {'holiday' in entry ? <a href="#holidays" onClick={() => setPicked(entry.holiday)}>{entry.text}</a> :
          <a href={`#event-${entry.index}`} onClick={() => document.querySelector(`#event-${entry.index}`)?.setAttribute('open', '')}>{entry.text}</a>}
      </div>)}
      {!entries.length && <p>No dates listed for this {week ? 'week' : 'month'}. Look ahead or review the next holiday.</p>}
    </section>
    {area && <>
      <p>Food applications first, then leads to verify. We prioritize organizer attendance evidence, estimates, bakery fit and event scale, then upcoming cutoffs and distance. Extra trips require organizer evidence or a food-themed series with at least three listed dates and a source. Repeat dates don’t measure popularity.</p>
      <small>Approximate straight-line miles from ZIP center, not driving miles. Check the route, permits, availability and total cost before applying. Organizer pages checked {dateLabel(area.checked)}{area.stale && ' · over 30 days old'}. <a {...external} href="https://suumer.com/">Suumer</a> listings are not confirmed openings. ZIP centers via <a {...external} href="https://www.geonames.org/">GeoNames</a>.</small>
      <EventGroup id="event-list" today={today} title={`Nearby · within ${area.miles} miles`} items={area.near} offset={0} />
      {area.stretchMiles && <EventGroup id="longer-trips" today={today} title={`Worth a longer trip? · over ${area.miles} to ${area.stretchMiles} miles`} items={area.stretch} offset={area.near.length} />}
      {area.updates.length > 0 && <EventGroup today={today} title="Pending or unavailable nearby" items={area.updates} offset={eventsInRange.length} />}
    </>}
    <section id="holidays" className="card">
      <h2>Holiday trends</h2>
      <select aria-label="Choose a holiday" value={chosen?.date ?? ''} onChange={e => { setPicked(e.target.value); setAnchor(e.target.value) }}>
        <option value="" disabled>Choose a holiday</option>
        {events.map(h => <option key={h.date} value={h.date}>{h.name} · {dateLabel(h.date)}</option>)}
      </select>
      {chosen && <Readings key={chosen.id} holiday={chosen} region={plan.region} />}
    </section>
  </>
}

export default function WorkspaceTrends() {
  const [id, select] = useState<string>()
  const [attempt, retry] = useState(0)
  const [plan, setPlan] = useState<Plan>()
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    setError('')
    setPlan(undefined)
    fetch('/api/workspace/trends', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store',
      body: JSON.stringify({ locationId: id }), signal: controller.signal,
    }).then(async response => {
      const data = await response.json()
      if (controller.signal.aborted) return
      if (!response.ok) setError(data.error || 'Unable to load this bakery.')
      else setPlan(data)
    }).catch(() => { if (!controller.signal.aborted) setError('Unable to load this bakery. Check your connection.') })
    return () => controller.abort()
  }, [id, attempt])
  const area = plan?.area
  return <main id="main-content" className="ws-planner">
    <h1>Trends &amp; events</h1>
    <div className="actions">
      <a href="/workspace/onboarding">Edit locations &amp; travel limits</a>
      {plan && <a href="#holidays">Holiday trends ↓</a>}
      {(plan || error) && <button className="secondary" onClick={() => retry(attempt + 1)}>Refresh</button>}
      <a href="/studio.html#videos">Bakery videos</a>
      <a href="/studio.html#trends">Public trends</a>
    </div>
    {error ? <p role="alert">{error}</p> : !plan ? <p role="status">Checking your bakery calendar…</p> : <>
      <section className="card">
        <label>Business location<select value={plan.selected} onChange={e => select(e.target.value)}>
          {plan.locations.map(l => <option value={l.id} key={l.id}>{l.name} · {l.city}, {l.region}</option>)}
        </select></label>
        {plan.notice && <p role="status">{plan.notice}</p>}
        {area && <>
          <div><b>{area.zip} · {area.miles} mi usual{area.stretchMiles ? ` · ${area.stretchMiles} mi maximum` : ' · no extra travel'}</b>
            <small>{area.scanned && area.through && `Scanned ${dateLabel(area.scanned)} through ${dateLabel(area.through)}. `}
              {area.scanned && area.scanned.slice(0, 7) < plan.calendar.today.slice(0, 7) && 'Older results. '}
              {area.partial && 'Some feeds unavailable. '}{area.capped && 'High volume: sample only. '}
              {area.background ? 'Monthly scans queued.' : 'Monthly checks when opened.'}</small>
          </div>
          <div>{area.forecast.length ? <><a {...external} href={area.weatherUrl}>NWS · {area.city} ↗</a> · {area.forecast.join(' · ')}</> : 'Local weather unavailable.'}</div>
          <div className="actions">
            <a href="#event-list">{area.near.length} nearby ↓</a>
            {area.stretchMiles && <a href="#longer-trips">{area.stretch.length} farther ↓</a>}
          </div>
        </>}
      </section>
      <Calendar key={plan.selected} plan={plan} />
    </>}
  </main>
}
