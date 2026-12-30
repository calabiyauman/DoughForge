import { TrendIdeas } from '@/components/workspace/ideas/TrendIdeas'
import { SalesReport } from '@/components/workspace/SalesReport'
import { ShopOrderSummary } from '@/components/workspace/ShopOrderSummary'
import { BakeryReport } from '@/components/workspace/WorkspaceOverview'
import { ANALYTICS_RETENTION_DAYS } from '@/lib/workspace/analytics'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { openWorkspacePage } from '@/lib/workspace/page'
import { buildSalesReport } from '@/lib/workspace/salesReport'
import { getBakeryReport, listBakeryAnalytics } from '@/lib/workspace/service'

export const dynamic = 'force-dynamic'

type Search = Record<string, string | string[] | undefined>

export default async function ReportsPage({ searchParams }: { searchParams: Search }) {
  if (!isWorkspaceConfigured()) return null
  const { actor, store, snapshot, role } = await openWorkspacePage('/workspace/sales')
  const report = roleAllows(role, 'read-reports') ? await getBakeryReport(store, actor) : null
  const analytics = roleAllows(role, 'read-analytics') ? await listBakeryAnalytics(store, actor) : null
  const one = (key: string) => typeof searchParams[key] === 'string' ? searchParams[key] as string : null
  const sales = report && snapshot.sales.length
    ? buildSalesReport({ ...snapshot, today: report.generatedForDate }, { period: one('period'), location: one('location') })
    : null
  return (
    <main id="main-content">
      <h1>Reports</h1>
      {snapshot.sales.length === 0 && roleAllows(role, 'import-sales') ? (
        <div className="card">
          <h2>Add your sales to see more</h2>
          <p>Import a file from your register or a spreadsheet, and these numbers will include it.</p>
          <p><a href="/workspace/sales/import">Import sales</a></p>
        </div>
      ) : null}
      {snapshot.sales.length === 0 && report ? <TrendIdeas purpose="make" title="What’s popular right now" intro="While your own sales come in, here’s what people are interested in." /> : null}
      {sales ? <SalesReport report={sales} base="/workspace/sales" importHref="/workspace/sales/import" /> : null}
      {report ? <BakeryReport report={report} /> : <p>Owners and managers can see the full report.</p>}
      {report ? <ShopOrderSummary requests={snapshot.requests} invoices={snapshot.invoices} /> : null}
      {analytics ? (
        <div className="card">
          <h2>Shop activity</h2>
          <p>Last {ANALYTICS_RETENTION_DAYS} days.</p>
          <dl className="numbers">
            <div><dt>Website and shop page views</dt><dd>{analytics.counts.page_view}</dd></div>
            <div><dt>Requests and orders received</dt><dd>{analytics.counts.order_started}</dd></div>
            <div><dt>Orders completed</dt><dd>{analytics.counts.order_completed}</dd></div>
            <div><dt>Campaign drafts</dt><dd>{analytics.counts.campaign_draft_saved}</dd></div>
          </dl>
        </div>
      ) : null}
    </main>
  )
}
