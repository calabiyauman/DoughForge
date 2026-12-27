import { showNumber, showUsd, Stat } from '@/components/admin/parts'
import styles from '@/components/admin/admin.module.css'
import { requireSiteOwner } from '@/lib/admin/access'
import { adminDb } from '@/lib/admin/database'
import { adminOverview } from '@/lib/admin/overview'
import { getAuth } from '@/lib/auth'
import { earlyAccessStore } from '@/lib/earlyAccess/store'

export const dynamic = 'force-dynamic'

export default async function AdminOverviewPage() {
  await requireSiteOwner()
  const { accounts, bakeries, requests, pageViews, aiSpentUsd, attention } = await adminOverview(await getAuth(), await adminDb(), await earlyAccessStore())
  return (
    <>
      <span className="overline">Site owner</span>
      <h1>DoughForge admin</h1>
      <div className={styles.stats}>
        <Stat value={showNumber(bakeries.total)} label="Bakeries" note={`${showNumber(bakeries.newThisWeek)} new this week, ${showNumber(bakeries.unfinished)} still setting up`} />
        <Stat value={showNumber(accounts.total)} label="Accounts" note={`${showNumber(accounts.newThisWeek)} new this week`} />
        <Stat value={showNumber(accounts.activeThisWeek)} label="Active accounts" note="Signed in or used in the last 7 days" />
        <Stat value={showNumber(requests.total)} label="Early-access requests" note={`${showNumber(requests.new)} new, ${showNumber(requests.joined)} joined`} />
        <Stat value={showNumber(pageViews)} label="Page views" note="Last 7 days. Views, not people" />
        <Stat value={showUsd(aiSpentUsd)} label="AI cost this month" note="Our estimate for the bakery assistant only" />
      </div>
      <section className={`card ${styles.section}`}>
        <h2>Needs attention</h2>
        {attention.length
          ? <ul>{attention.map(({ text, href }) => <li key={text}>{href ? <a href={href}>{text}</a> : text}</li>)}</ul>
          : <p>Nothing right now.</p>}
      </section>
    </>
  )
}
