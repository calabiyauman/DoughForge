'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { useSpecialtyTopics } from '@/components/bakery-specialties/BakerySpecialties'
import { HolidayMomentum } from '@/components/trends/HolidayMomentum'
import { useWorkspaceBackend } from '@/components/workspace/backend'
import { addCalendarDays } from '@/lib/trends/dates'
import type { LocalPlan } from '@/lib/trends/localPlan'
import { readHoliday, type HolidayReport } from '@/lib/trends/publicReadings'
import type { Opportunity } from '@/lib/trends/recommendEvents'
import { campaignLink } from '@/lib/workspace/campaignLinks'
import type { IdeaInput, PublicLocation } from '@/lib/workspace/types'

export type Plan = LocalPlan & { selected: string; locations: PublicLocation[] }
type Holiday = Plan['calendar']['events'][number]
export type StartIdea = (idea: Partial<IdeaInput>) => void

const dateLabel = (date: string) => new Date(`${date}T12:00Z`).toLocaleDateString('en-US', {
  timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric',
})
const external = { target: '_blank', rel: 'noopener noreferrer' }

function Readings({ holiday, region, today }: { holiday: Holiday; region: string; today: string }) {
  const { link } = useWorkspaceBackend()
  const [report, setReport] = useState<HolidayReport | null>()
  const specialties = useSpecialtyTopics(report?.rows)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    setReport(undefined)
    readHoliday(holiday.id, controller.signal)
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
        <a className="plan" aria-label={`Plan a post for ${row.name}`} href={link(campaignLink({ title: `${holiday.name}: ${row.name}`, topic: row.name, date: holiday.planFrom < today ? today : holiday.planFrom }))}>Plan a post</a>
      </div>)}
    </>}
    <a {...external} href={`https://trends.google.com/trends/explore?geo=US${region ? '-' + region : ''}&q=${encodeURIComponent(holiday.name)}`}>Explore {holiday.name} on Google Trends · {region || 'US'} ↗</a>
  </>
}

// What a baker would want to remember about an event.
function eventIdea(item: Opportunity): Partial<IdeaInput> {
  return {
    name: item.name.slice(0, 120), url: item.links[0]?.[1] ?? '', date: item.start ?? '',
    notes: [item.place, item.status, ...item.milestones.map(m => `${m.label}: ${dateLabel(m.date)}`), item.fee, item.note].filter(Boolean).join('\n').slice(0, 2000),
  }
}

function EventGroup({ title, items, offset, today, id, onIdea }: { title: string; items: Opportunity[]; offset: number; today: string; id?: string; onIdea: StartIdea }) {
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
      <div className="actions">{item.links.map(([label, url]) => <a key={url} {...external} href={url}>{label} ↗</a>)}
        <button type="button" className="secondary" aria-label={`Save ${item.name} as an idea`} onClick={() => onIdea(eventIdea(item))}>Save idea</button></div>
    </details>)}
  </section>
}

function Calendar({ plan, onIdea }: { plan: Plan; onIdea: StartIdea }) {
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
      <EventGroup onIdea={onIdea} id="event-list" today={today} title={`Nearby · within ${area.miles} miles`} items={area.near} offset={0} />
      {area.stretchMiles && <EventGroup onIdea={onIdea} id="longer-trips" today={today} title={`Worth a longer trip? · over ${area.miles} to ${area.stretchMiles} miles`} items={area.stretch} offset={area.near.length} />}
      {area.updates.length > 0 && <EventGroup onIdea={onIdea} today={today} title="Pending or unavailable nearby" items={area.updates} offset={eventsInRange.length} />}
    </>}
    <section id="holidays" className="card">
      <h2>Holiday trends</h2>
      <select aria-label="Choose a holiday" value={chosen?.date ?? ''} onChange={e => { setPicked(e.target.value); setAnchor(e.target.value) }}>
        <option value="" disabled>Choose a holiday</option>
        {events.map(h => <option key={h.date} value={h.date}>{h.name} · {dateLabel(h.date)}</option>)}
      </select>
      {chosen && <Readings key={chosen.id} holiday={chosen} region={plan.region} today={today} />}
    </section>
  </>
}

// "load" gets the bakery's own calendar in the workspace. The demo passes a public one.
export function BakeryPlanner({ load, tools, onIdea }: {
  load: (locationId: string | undefined, signal: AbortSignal) => Promise<Plan>
  tools?: ReactNode
  onIdea: StartIdea
}) {
  const [id, select] = useState<string>()
  const [attempt, retry] = useState(0)
  const [plan, setPlan] = useState<Plan>()
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    setError('')
    setPlan(undefined)
    load(id, controller.signal)
      .then(found => { if (!controller.signal.aborted) setPlan(found) })
      .catch((problem: Error) => { if (!controller.signal.aborted) setError(problem.message) })
    return () => controller.abort()
  }, [load, id, attempt])
  const area = plan?.area
  return <>
    <div className="actions">
      {tools}
      {plan && <a href="#holidays">Holiday trends ↓</a>}
      {(plan || error) && <button type="button" className="secondary" onClick={() => retry(attempt + 1)}>Refresh</button>}
    </div>
    {error ? <p role="alert">{error}</p> : !plan ? <p role="status">Checking your bakery calendar…</p> : <>
      {(plan.locations.length > 0 || plan.notice || area) && <section className="card">
        {plan.locations.length > 0 && <label>Business location<select value={plan.selected} onChange={e => select(e.target.value)}>
          {plan.locations.map(l => <option value={l.id} key={l.id}>{l.name} · {l.city}, {l.region}</option>)}
        </select></label>}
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
      </section>}
      <Calendar key={plan.selected + (area?.zip ?? '')} plan={plan} onIdea={onIdea} />
    </>}
  </>
}
