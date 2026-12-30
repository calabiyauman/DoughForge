import { pageNumber, Pager, Search, searchText, showDate } from '@/components/admin/parts'
import styles from '@/components/admin/admin.module.css'
import { EarlyAccessActions } from '@/components/early-access/EarlyAccessActions'
import { adminTitle, requireSiteOwner } from '@/lib/admin/access'
import { adminDb } from '@/lib/admin/database'
import { inviteStore, requestKey } from '@/lib/admin/invites'
import { demoSettings } from '@/lib/demoBooking/settings'
import { demoStore } from '@/lib/demoBooking/store'
import { adminList } from '@/lib/earlyAccess/adminList'
import { openEarlyAccess } from '@/lib/earlyAccess/gate'
import { earlyAccessStore } from '@/lib/earlyAccess/store'
import { mayReceiveMarketing } from '@/lib/earlyAccess/types'
import { ANALYTICS_RETENTION_DAYS } from '@/lib/workspace/analytics'

export const dynamic = 'force-dynamic'
export const generateMetadata = () => adminTitle('Early-access requests')

const PAGE = 50

export default async function EarlyAccessAdminPage({ searchParams }: { searchParams: { q?: string; page?: string } }) {
  await requireSiteOwner()
  const search = searchText(searchParams.q)
  const page = pageNumber(searchParams.page)
  const [store, db] = await Promise.all([earlyAccessStore(), adminDb()])
  const [requests, counts, demos, { timeZone }] = await Promise.all([store.list(), store.counts(), demoStore(db).list(), demoSettings(db)])
  const states = await inviteStore(db).states(requests.map(({ email }) => requestKey(email)))
  const rows = adminList({ requests, states, demos, timeZone, search, now: new Date() })
  return (
    <>
      <h1>Early-access requests</h1>
      <p>{openEarlyAccess() ? 'The form is open.' : 'The form is closed, so visitors see “Opening soon”. You can still manage earlier requests here.'}</p>
      <p>
        <strong>{requests.length}</strong> on the list, and <strong>{requests.filter(mayReceiveMarketing).length}</strong> agreed to marketing.
        In the last {ANALYTICS_RETENTION_DAYS} days: {counts.landingViews} home page views, {counts.demoViews} opens of the demo workspace and {counts.requests} completed forms, including repeats.
      </p>
      <p>To invite someone, go to <a href="/admin/rollout">Rollout and invites</a>. To arrange a demo, go to <a href="/admin/demos">Demos</a>.</p>
      <div className="card">
        <p><a className="btn" style={{ color: 'white' }} href="/api/admin/early-access" download>Download the marketing list (CSV)</a></p>
        <p>
          It has only people who agreed to marketing and haven’t unsubscribed. Download it again before each email, and put each person’s own unsubscribe link in what you send them.
          Emails aren’t verified.
        </p>
      </div>
      <Search label="Search by email, name, bakery or campaign" value={search} />
      {rows.length === 0 ? <p className="card">{search ? 'Nobody matches that search.' : 'No requests yet.'}</p> : (
        <ul className={styles.list}>
          {rows.slice((page - 1) * PAGE, page * PAGE).map((row) => (
            <li key={row.key} className="card">
              <h2>{row.bakeryName || row.name || row.email}</h2>
              <p>{[row.name, row.email].filter(Boolean).join(' · ')}</p>
              <dl className={styles.facts}>
                <div><dt>Joined</dt><dd>{showDate(row.createdAt)}</dd></div>
                <div><dt>Confirmation email</dt><dd>{row.confirmation}</dd></div>
                <div><dt>Marketing</dt><dd>{row.marketing}</dd></div>
                <div><dt>Demo</dt><dd>{row.demo}</dd></div>
                <div><dt>Invite</dt><dd>{row.invite}</dd></div>
                <div><dt>Campaign tags</dt><dd>{row.campaign}</dd></div>
                <div><dt>Deleted after</dt><dd>{showDate(row.expiresAt)}</dd></div>
              </dl>
              <EarlyAccessActions target={row.key} email={row.email} canStop={mayReceiveMarketing(row)} tried={row.welcome !== null} />
            </li>
          ))}
        </ul>
      )}
      <Pager page={page} size={PAGE} total={rows.length} search={search} />
    </>
  )
}
