'use client'

import { useId } from 'react'
import { showDay, showTimeOfDay, zoneName } from '@/lib/demoBooking/when'
import styles from './demo-booking.module.css'

// Times are in the visitor's own zone, so a late time can fall on a different day than the owner's.
export function TimePicker({ times, chosen, onChoose, timeZone }: {
  times: string[]; chosen: string; onChoose: (time: string) => void; timeZone: string
}) {
  const name = useId()
  const days = [...new Set(times.map(time => showDay(time, timeZone)))]
  const day = showDay(chosen || times[0], timeZone)
  return (
    <>
      <label className={styles.field}>Day
        <select value={day} onChange={event => onChoose(times.find(time => showDay(time, timeZone) === event.target.value) ?? '')}>
          {days.map(label => <option key={label}>{label}</option>)}
        </select>
      </label>
      <fieldset className={styles.times}>
        <legend>Time <span>({zoneName(timeZone)})</span></legend>
        {times.filter(time => showDay(time, timeZone) === day).map(time => (
          <label key={time}>
            <input type="radio" name={name} value={time} checked={time === chosen} onChange={() => onChoose(time)} />
            <span>{showTimeOfDay(time, timeZone)}</span>
          </label>
        ))}
      </fieldset>
    </>
  )
}
