import { BakeryReport } from '@/components/workspace/WorkspaceOverview'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { openWorkspacePage } from '@/lib/workspace/page'
import { getBakeryReport, listBakeryAnalytics } from '@/lib/workspace/service'

export const dynamic = 'force-dynamic'

export default async function ReportsPage() {
  if (!isWorkspaceConfigured()) return null
  const { actor, store, snapshot, role } = await openWorkspacePage('/workspace/sales')
  const report = roleAllows(role, 'read-reports') ? await getBakeryReport(store, actor) : null
  const analytics = roleAllows(role, 'read-analytics') ? await listBakeryAnalytics(store, actor) : null
  const { weeklyOrders, weeklyRevenueCents } = snapshot.bakery.goals
  return (
    <main id="main-content">
      <h1>Reports</h1>
      <p>Your weekly goal is {weeklyOrders} orders and ${(weeklyRevenueCents / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })} in sales.</p>
      {snapshot.sales.length === 0 && roleAllows(role, 'import-sales') ? (
        <div className="card">
          <h2>Add your sales to see more</h2>
          <p>Import a file from your register or a spreadsheet, and these numbers will include it.</p>
          <p><a href="/workspace/sales/import">Import sales</a></p>
        </div>
      ) : null}
      {report ? <BakeryReport report={report} /> : <p>Owners and managers can see the full report.</p>}
      {analytics ? (
        <div className="card">
          <h2>Shop activity</h2>
          <dl className="numbers">
            <div><dt>Page views</dt><dd>{analytics.counts.page_view}</dd></div>
            <div><dt>Orders started</dt><dd>{analytics.counts.order_started}</dd></div>
            <div><dt>Orders completed</dt><dd>{analytics.counts.order_completed}</dd></div>
            <div><dt>Campaign drafts</dt><dd>{analytics.counts.campaign_draft_saved}</dd></div>
          </dl>
        </div>
      ) : null}
    </main>
  )
}
