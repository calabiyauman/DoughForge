import { showDate, showNumber, Stat, TallyTable } from '@/components/admin/parts'
import styles from '@/components/admin/admin.module.css'
import { adminTitle, requireSiteOwner } from '@/lib/admin/access'
import { adminDb } from '@/lib/admin/database'
import { daysIn, earliestDay, eventGroups, pageViewReport, parseRange } from '@/lib/admin/pageViews'
import { ANALYTICS_RETENTION_DAYS } from '@/lib/workspace/analytics'

export const dynamic = 'force-dynamic'
export const generateMetadata = () => adminTitle('Page views')

export default async function AnalyticsPage({ searchParams }: { searchParams: { from?: string; to?: string } }) {
  await requireSiteOwner()
  const range = parseRange(searchParams.from, searchParams.to)
  const groups = await eventGroups(await adminDb(), range)
  const report = groups && pageViewReport(groups, range)
  const busiest = Math.max(1, ...(report?.days.map(({ count }) => count) ?? []))
  const earliest = earliestDay()
  const last = parseRange(undefined, undefined).to
  const daysAgo = (days: number) => `?from=${daysIn({ from: earliest, to: last }).at(-days)}&to=${last}`
  return (
    <>
      <h1>Page views</h1>
      <p>
        These are views, not people: one person can make many. We don’t track visitors, so there’s no count of them.
        Your own visits and known bots are left out. Days run on UTC time and are kept for {ANALYTICS_RETENTION_DAYS} days.
      </p>
      <form className={styles.search}>
        <label>From<input type="date" name="from" defaultValue={range.from} min={earliest} max={last} /></label>
        <label>To<input type="date" name="to" defaultValue={range.to} min={earliest} max={last} /></label>
        <button type="submit">Show</button>
      </form>
      <nav className={styles.pager} aria-label="Quick date ranges">
        <a href={daysAgo(7)}>Last 7 days</a><a href={daysAgo(30)}>Last 30 days</a><a href={daysAgo(ANALYTICS_RETENTION_DAYS)}>Last {ANALYTICS_RETENTION_DAYS} days</a>
      </nav>
      {!report ? <p className="card">There’s too much here to add up at once. Choose fewer days.</p> : (
        <>
          <div className={styles.stats}><Stat value={showNumber(report.total)} label="Page views" note={`${showDate(range.from)} to ${showDate(range.to)}`} /></div>
          <section className={`card ${styles.section}`}>
            <h2>Views by day</h2>
            {report.total ? (
              <>
                <div className={styles.chart} aria-hidden="true">
                  {report.days.map(({ label, count }) => <span key={label} title={`${showDate(label)}: ${showNumber(count)}`} style={{ height: `${count / busiest * 100}%` }} />)}
                </div>
                <div className={styles.ends} aria-hidden="true"><span>{showDate(range.from)}</span><span>Most in a day: {showNumber(busiest)}</span><span>{showDate(range.to)}</span></div>
                <details>
                  <summary>Show the numbers</summary>
                  <table className={styles.table}>
                    <tbody>{report.days.map(({ label, count }) => <tr key={label}><th scope="row">{showDate(label)}</th><td>{showNumber(count)}</td></tr>)}</tbody>
                  </table>
                </details>
              </>
            ) : <p>No page views on these days.</p>}
          </section>
          <TallyTable title="From first look to finished bakery" rows={report.funnel} empty=""
            note="How many times each step happened. Steps aren’t linked to the same person, so don’t read them as a conversion rate. Deleting a bakery removes its “set up” count." />
          <div className={styles.tables}>
            <TallyTable title="Parts of DoughForge" rows={report.areas} empty="No page views on these days."
              note={report.studioViews ? undefined : 'No Studio views were recorded on these days. If people are using it, its counting script may not be installed.'} />
            <TallyTable title="Top pages" rows={report.pages} empty="No page views on these days." />
            <TallyTable title="Where views came from" rows={report.referrers} empty="No page views on these days." note="The website’s name only." />
            <TallyTable title="Campaigns" rows={report.campaigns} empty="No tagged links were opened. Add utm_source, utm_medium and utm_campaign to a link to see it here." note="Source / medium / campaign" />
            <TallyTable title="Devices" rows={report.devices} empty="No page views on these days." />
          </div>
        </>
      )}
    </>
  )
}
