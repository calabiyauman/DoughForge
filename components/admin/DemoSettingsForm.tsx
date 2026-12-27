'use client'

import { useState, type FormEvent } from 'react'
import type { DateRange, DemoMethod, DemoSettings, WeeklyHours } from '@/lib/demoBooking/types'
import styles from './admin.module.css'
import { useAdminAction } from './useAdminAction'

// Most weeks are planned from Monday.
const DAYS = [[1, 'Monday'], [2, 'Tuesday'], [3, 'Wednesday'], [4, 'Thursday'], [5, 'Friday'], [6, 'Saturday'], [0, 'Sunday']] as const

export function DemoSettingsForm({ settings, timeZones }: { settings: DemoSettings; timeZones: string[] }) {
  const [hours, setHours] = useState<WeeklyHours[]>(settings.hours)
  const [blocked, setBlocked] = useState<DateRange[]>(settings.blocked)
  const [method, setMethod] = useState<DemoMethod>(settings.method)
  const { run, busy, error, message } = useAdminAction()

  const changeHours = (row: WeeklyHours, change: Partial<WeeklyHours>) => setHours(hours.map(other => other === row ? { ...row, ...change } : other))
  const changeBlocked = (row: DateRange, change: Partial<DateRange>) => setBlocked(blocked.map(other => other === row ? { ...row, ...change } : other))

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const number = (name: string) => Number(form.get(name))
    void run({
      action: 'save-demo-settings', target: 'settings',
      settings: {
        timeZone: String(form.get('timeZone')), hours, blocked, method, videoLink: String(form.get('videoLink') ?? settings.videoLink),
        lengthMinutes: number('lengthMinutes'), gapMinutes: number('gapMinutes'), noticeHours: number('noticeHours'), daysAhead: number('daysAhead'),
      },
    })
  }

  return (
    <form onSubmit={submit}>
      <fieldset className={styles.plain}>
        <legend>Weekly hours</legend>
        <p>Leave a day empty if you don’t give demos then.</p>
        {DAYS.map(([day, name]) => (
          <div key={day} className={styles.day} role="group" aria-label={name}>
            <strong>{name}</strong>
            <div>
              {hours.filter(row => row.day === day).map((row, index) => (
                <div key={index} className={styles.range}>
                  <label>From<input type="time" required value={row.from} onChange={event => changeHours(row, { from: event.target.value })} /></label>
                  <label>To<input type="time" required value={row.to} onChange={event => changeHours(row, { to: event.target.value })} /></label>
                  <button type="button" className="secondary" aria-label={`Remove these ${name} hours`} onClick={() => setHours(hours.filter(other => other !== row))}>Remove</button>
                </div>
              ))}
              <button type="button" className="secondary" aria-label={`Add ${name} hours`} onClick={() => setHours([...hours, { day, from: '', to: '' }])}>Add hours</button>
            </div>
          </div>
        ))}
      </fieldset>
      <label>Your time zone
        <select name="timeZone" defaultValue={settings.timeZone}>{timeZones.map(zone => <option key={zone} value={zone}>{zone.replace(/_/g, ' ')}</option>)}</select>
      </label>
      <div className={styles.numbers}>
        <label>Demo length (minutes)<input name="lengthMinutes" type="number" min={10} max={240} required defaultValue={settings.lengthMinutes} /></label>
        <label>Gap between demos (minutes)<input name="gapMinutes" type="number" min={0} max={240} required defaultValue={settings.gapMinutes} /></label>
        <label>Least notice (hours)<input name="noticeHours" type="number" min={0} max={336} required defaultValue={settings.noticeHours} /></label>
        <label>How far ahead (days)<input name="daysAhead" type="number" min={1} max={90} required defaultValue={settings.daysAhead} /></label>
      </div>
      <fieldset className={styles.plain}>
        <legend>How demos happen</legend>
        <label className={styles.choice}><input type="radio" name="method" checked={method === 'video'} onChange={() => setMethod('video')} />Video call</label>
        <label className={styles.choice}><input type="radio" name="method" checked={method === 'phone'} onChange={() => setMethod('phone')} />Phone call. We’ll ask for their number.</label>
        {method === 'video' ? <label>Video link<input name="videoLink" type="url" placeholder="https://" maxLength={500} required={hours.length > 0} defaultValue={settings.videoLink} /></label> : null}
        {method === 'video' ? <p>Everyone who books gets this link.</p> : null}
      </fieldset>
      <fieldset className={styles.plain}>
        <legend>Days off</legend>
        <p>Nobody can book on these dates. For one day, use the same date twice. Demos already booked stay booked.</p>
        {blocked.map((row, index) => (
          <div key={index} className={styles.range}>
            <label>First day<input type="date" required value={row.from} onChange={event => changeBlocked(row, { from: event.target.value, to: row.to || event.target.value })} /></label>
            <label>Last day<input type="date" required min={row.from} value={row.to} onChange={event => changeBlocked(row, { to: event.target.value })} /></label>
            <button type="button" className="secondary" aria-label="Remove these days off" onClick={() => setBlocked(blocked.filter(other => other !== row))}>Remove</button>
          </div>
        ))}
        <button type="button" className="secondary" onClick={() => setBlocked([...blocked, { from: '', to: '' }])}>Add days off</button>
      </fieldset>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <p role="status">{message}</p>
      <button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
    </form>
  )
}
