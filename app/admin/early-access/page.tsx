import { EarlyAccessList } from '@/components/early-access/EarlyAccessList'
import { adminTitle, requireSiteOwner } from '@/lib/admin/access'
import { openEarlyAccess } from '@/lib/earlyAccess/gate'
import { earlyAccessStore } from '@/lib/earlyAccess/store'
import { ANALYTICS_RETENTION_DAYS } from '@/lib/workspace/analytics'

export const dynamic = 'force-dynamic'
export const generateMetadata = () => adminTitle('Early-access requests')

export default async function EarlyAccessAdminPage() {
  await requireSiteOwner()
  const store = await earlyAccessStore()
  const [requests, counts] = await Promise.all([store.list(), store.counts()])
  return (
    <>
      <h1>Early-access requests</h1>
      <p>{openEarlyAccess() ? 'The form is open.' : 'The form is closed, so visitors see “Opening soon”. You can still manage earlier requests here.'}</p>
      <p>
        <strong>{requests.length}</strong> on the list. In the last {ANALYTICS_RETENTION_DAYS} days: {counts.landingViews} home page views,{' '}
        {counts.demoViews} demo opens and {counts.requests} completed forms, including repeats.
      </p>
      <p>To invite someone on this list, go to <a href="/admin/rollout">Rollout and invites</a>.</p>
      <p><a href="/api/admin/early-access" download>Download as a spreadsheet (CSV)</a></p>
      <p>Emails aren’t verified. Only send marketing to people marked Yes.</p>
      <EarlyAccessList rows={requests.map(({ createdAt, expiresAt, ...row }) => ({
        ...row, requested: createdAt.toISOString().slice(0, 10), deletedAfter: expiresAt.toISOString().slice(0, 10),
      }))} />
    </>
  )
}
