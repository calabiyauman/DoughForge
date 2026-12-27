import { DemoActions } from '@/components/admin/DemoActions'
import { Tag } from '@/components/admin/parts'
import styles from '@/components/admin/admin.module.css'
import { adminTitle, requireSiteOwner } from '@/lib/admin/access'
import { adminDb } from '@/lib/admin/database'
import { openDemos } from '@/lib/demoBooking/handlers'
import { demoSettings } from '@/lib/demoBooking/settings'
import { demoStore, type Demo, type EmailState } from '@/lib/demoBooking/store'
import type { DemoMethod } from '@/lib/demoBooking/types'
import { showWhen, zoneName } from '@/lib/demoBooking/when'
import { demoLabel } from '@/lib/earlyAccess/adminList'

export const dynamic = 'force-dynamic'
export const generateMetadata = () => adminTitle('Demos')

const PAST_SHOWN = 100

function howLabel(method: DemoMethod): string {
  switch (method) {
    case 'video': return 'Video call'
    case 'phone': return 'Phone call'
    default: {
      const exhaustive: never = method
      return exhaustive
    }
  }
}

function emailLabel(state: EmailState | null): string {
  switch (state) {
    case 'sent': return 'Sent'
    case 'failed': return 'Not sent'
    case 'unknown': return 'Not confirmed. It may not have arrived.'
    case 'off': return 'Not sent. Email isn’t set up or is switched off.'
    case null: return 'None'
    default: {
      const exhaustive: never = state
      return exhaustive
    }
  }
}

function DemoCard({ demo, timeZone, now }: { demo: Demo; timeZone: string; now: Date }) {
  const upcoming = demo.status === 'booked' && !!demo.start && demo.start > now
  const waiting = demo.status === 'requested'
  return (
    <li className="card">
      <h3>{demo.start ? showWhen(demo.start, timeZone) : 'No time yet'} {upcoming || waiting ? null : <Tag stopped={demo.status === 'no-show'}>{demoLabel(demo, timeZone, now)}</Tag>}</h3>
      <p><strong>{[demo.bakeryName, demo.name].filter(Boolean).join(' · ') || 'No name given'}</strong></p>
      <dl className={styles.facts}>
        <div><dt>Email</dt><dd><a href={`mailto:${demo.email}`}>{demo.email}</a></dd></div>
        {demo.phone ? <div><dt>Phone</dt><dd><a href={`tel:${demo.phone.replace(/[^\d+]/g, '')}`}>{demo.phone}</a></dd></div> : null}
        <div><dt>How</dt><dd>{demo.videoLink ? <a href={demo.videoLink} target="_blank" rel="noreferrer">{howLabel(demo.method)}</a> : howLabel(demo.method)}</dd></div>
        <div><dt>Their time zone</dt><dd>{zoneName(demo.timeZone)}</dd></div>
        {waiting ? null : <div><dt>Latest email to them</dt><dd>{emailLabel(demo.visitorEmail)}</dd></div>}
        {demo.ownerEmail ? <div><dt>Latest email to you</dt><dd>{emailLabel(demo.ownerEmail)}</dd></div> : null}
      </dl>
      <DemoActions id={demo._id} who={demo.bakeryName || demo.name || demo.email} stage={waiting ? 'waiting' : upcoming ? 'upcoming' : 'past'} status={demo.status} note={demo.note} zone={zoneName(timeZone)} />
    </li>
  )
}

export default async function DemosPage() {
  await requireSiteOwner()
  const db = await adminDb()
  const [demos, { timeZone, hours }] = await Promise.all([demoStore(db).list(), demoSettings(db)])
  const now = new Date()
  const started = ({ start }: Demo) => start?.getTime() ?? 0
  const waiting = demos.filter(({ status }) => status === 'requested')
  const upcoming = demos.filter(({ status, start }) => status === 'booked' && start && start > now).sort((a, b) => started(a) - started(b))
  const past = demos.filter(demo => !waiting.includes(demo) && !upcoming.includes(demo)).sort((a, b) => started(b) - started(a))
  const list = (rows: Demo[]) => <ul className={styles.list}>{rows.map(demo => <DemoCard key={demo._id} demo={demo} timeZone={timeZone} now={now} />)}</ul>
  return (
    <>
      <h1>Demos</h1>
      <p>Times are in {zoneName(timeZone)}.</p>
      <div className="card">
        <p>{!openDemos()
          ? 'Visitors can’t book yet, because the early access form is closed or demo booking is switched off.'
          : hours.length ? 'People who join the early access list can book a demo during your hours.' : 'You haven’t set any hours, so people can ask for a demo but can’t pick a time.'}</p>
        <p><a className="btn" style={{ color: 'white' }} href="/admin/demos/hours">{hours.length ? 'Change hours and settings' : 'Set your demo hours'}</a></p>
      </div>
      {waiting.length ? <section><h2>Waiting for a time ({waiting.length})</h2>{list(waiting)}</section> : null}
      <section><h2>Upcoming ({upcoming.length})</h2>{upcoming.length ? list(upcoming) : <p className="card">No demos coming up.</p>}</section>
      {past.length ? <section><h2>Past and cancelled</h2>{past.length > PAST_SHOWN ? <p>The latest {PAST_SHOWN} are shown.</p> : null}{list(past.slice(0, PAST_SHOWN))}</section> : null}
    </>
  )
}
