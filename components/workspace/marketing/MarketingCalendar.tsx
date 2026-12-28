'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { useWorkspaceBackend } from '@/components/workspace/backend'
import { addCalendarDays } from '@/lib/trends/dates'
import { campaignLink } from '@/lib/workspace/campaignLinks'
import { byPlannedDate, dayLabel, planOf, whenLabel } from '@/lib/workspace/marketing'
import type { Campaign } from '@/lib/workspace/types'
import styles from './marketing.module.css'

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const monday = (day: string) => addCalendarDays(day, -((new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7))
const monthTitle = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' })

export function MarketingCalendar({ campaigns, holidays, today }: {
  campaigns: Campaign[]
  holidays: { name: string; date: string }[]
  today: string
}) {
  const { link, photoSrc } = useWorkspaceBackend()
  const [picked, setPicked] = useState(today)
  const [week, setWeek] = useState(false)
  const [anchor, setAnchor] = useState(today)

  const first = week ? monday(anchor) : `${anchor.slice(0, 8)}01`
  const next = week ? addCalendarDays(first, 7) : `${addCalendarDays(first, 32).slice(0, 8)}01`
  const start = monday(first)
  const weeks = week ? 1 : Math.ceil((Date.parse(next) - Date.parse(start)) / 604_800_000)
  const days = Array.from({ length: weeks * 7 }, (_, index) => addCalendarDays(start, index))
  const on = (day: string) => campaigns.filter((campaign) => planOf(campaign).plannedOn === day).sort(byPlannedDate)
  const holiday = (day: string) => holidays.find(({ date }) => date === day)?.name
  const chosen = on(picked)
  const undated = campaigns.filter((campaign) => campaign.status === 'draft' && !planOf(campaign).plannedOn)
  const upcoming = campaigns.filter((campaign) => planOf(campaign).plannedOn >= today && planOf(campaign).plannedOn !== picked).sort(byPlannedDate).slice(0, 5)

  function move(day: string) {
    setAnchor(day)
    setPicked(day)
  }

  const entry = (campaign: Campaign) => {
    const plan = planOf(campaign)
    return (
      <li key={campaign.id} className="entry">
        {plan.photoId ? <img className="thumb" src={photoSrc(plan.photoId)} alt="" loading="lazy" /> : null}
        <div>
          <strong>{campaign.title}</strong>
          <small>{whenLabel(plan, today)} · {campaign.status === 'draft' ? 'Draft' : 'Approved'}</small>
        </div>
        <a className={`btn ${styles.quiet}`} aria-label={`Open ${campaign.title}`} href={link(campaignLink({ open: campaign.id }))}>Open</a>
      </li>
    )
  }

  return (
    <>
      <section className="card" aria-label="Calendar">
        <div className="toolbar">
          <h2 aria-live="polite">{week ? `Week of ${dayLabel(first, today)}` : monthTitle(first)}</h2>
          <div className={`buttons ${styles.months}`}>
            <button type="button" className="secondary" aria-pressed={!week} onClick={() => setWeek(false)}>Month</button>
            <button type="button" className="secondary" aria-pressed={week} onClick={() => { setWeek(true); setAnchor(picked) }}>Week</button>
            <button type="button" className="secondary" aria-label={week ? 'Previous week' : 'Previous month'} onClick={() => move(addCalendarDays(first, -1))}><ChevronLeft size={18} aria-hidden="true" /></button>
            <button type="button" className="secondary" onClick={() => move(today)}>Today</button>
            <button type="button" className="secondary" aria-label={week ? 'Next week' : 'Next month'} onClick={() => move(next)}><ChevronRight size={18} aria-hidden="true" /></button>
          </div>
        </div>
        <div className={styles.weekdays} aria-hidden="true">{WEEKDAYS.map((name) => <span key={name}>{name}</span>)}</div>
        <ol className={week ? `${styles.days} ${styles.week}` : styles.days}>
          {days.map((day) => {
            const posts = on(day)
            const special = holiday(day)
            const label = [dayLabel(day, today), day === today && 'today', special, posts.length && `${posts.length} ${posts.length === 1 ? 'post' : 'posts'}`].filter(Boolean).join(', ')
            return (
              <li key={day}>
                <button
                  type="button" aria-label={label} aria-pressed={day === picked} onClick={() => setPicked(day)}
                  className={[styles.day, day === today && styles.today, (day < first || day >= next) && styles.other].filter(Boolean).join(' ')}
                >
                  <b>{Number(day.slice(8))}</b>
                  {special ? <span className={styles.holiday}>{special}</span> : null}
                  {posts.slice(0, 2).map(({ id, title }) => <span key={id} className={styles.event}>{title}</span>)}
                  {posts.length > 2 ? <span className={styles.more}>+{posts.length - 2} more</span> : null}
                  {posts.length || special ? <span className={styles.dots}>{special ? <i className={styles.holidayDot} /> : null}{posts.slice(0, 3).map(({ id }) => <i key={id} />)}</span> : null}
                </button>
              </li>
            )
          })}
        </ol>
      </section>
      <section className="card" aria-live="polite">
        <div className="toolbar">
          <h2>{picked === today ? 'Today' : dayLabel(picked, today)}{holiday(picked) ? <small className={styles.special}>{holiday(picked)}</small> : null}</h2>
          <a className="btn" href={link(campaignLink({ date: picked }))}>Plan a post</a>
        </div>
        {chosen.length ? <ul className="rows">{chosen.map(entry)}</ul> : <p className="muted">Nothing planned for this day.</p>}
      </section>
      {upcoming.length ? <section className="card"><h2>Coming up</h2><ul className="rows">{upcoming.map(entry)}</ul></section> : null}
      {undated.length ? <section className="card"><h2>Drafts with no day yet</h2><ul className="rows">{undated.map(entry)}</ul></section> : null}
    </>
  )
}
