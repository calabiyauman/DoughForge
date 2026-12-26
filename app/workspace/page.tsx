import { nextBakeryTask } from '@/lib/workspace/dailyWork'
import { redirect } from 'next/navigation'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getWorkspaceActor } from '@/lib/workspace/session'
import { getMongoDb } from '@/lib/workspace/mongo'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { getWorkspaceHealth } from '@/lib/workspace/health'
import { calendarDateInTimeZone, getBakeryReport, getWorkspaceSnapshot, listBakeryAnalytics } from '@/lib/workspace/service'
import type { LocalReportContributionStatus } from '@/lib/workspace/types'
import { ANALYTICS_RETENTION_DAYS } from '@/lib/workspace/analytics'
import { WorkspaceBakeryDeletionForm } from '@/components/workspace/WorkspaceBakeryDeletionForm'
import { WorkspaceBakeryRestoreForm } from '@/components/workspace/WorkspaceBakeryRestoreForm'
import { WorkspaceCampaignForm } from '@/components/workspace/WorkspaceCampaignForm'
import { WorkspaceCatalogForm } from '@/components/workspace/WorkspaceCatalogForm'
import { WorkspaceAdsForm } from '@/components/workspace/WorkspaceAdsForm'
import { WorkspaceSalesImport } from '@/components/workspace/WorkspaceSalesImport'

export const dynamic = 'force-dynamic'

function contributionLabel(status: LocalReportContributionStatus, contributionCents: number | null, knownContributionCents: number | null): string {
  switch (status) {
    case 'ok':
      return `contribution $${((contributionCents ?? 0) / 100).toFixed(2)}`
    case 'partial':
      return `known contribution $${((knownContributionCents ?? 0) / 100).toFixed(2)}; overall contribution unavailable`
    case 'unavailable':
      return 'contribution unavailable'
    default: {
      const exhaustive: never = status
      return exhaustive
    }
  }
}

export default async function WorkspacePage() {
  if (!isWorkspaceConfigured()) return null

  const actor = await getWorkspaceActor()
  if (!actor) redirect('/sign-in?next=/workspace')

  const store = await getMongoWorkspaceStore()
  const snapshot = await getWorkspaceSnapshot(store, actor)
  if (!snapshot || !snapshot.bakery.onboardingComplete) {
    redirect('/workspace/onboarding')
  }

  const role = snapshot.membership.role
  const task = nextBakeryTask({
    role,
    products: snapshot.catalog.length,
    campaigns: snapshot.campaigns,
    requests: snapshot.requests,
    today: calendarDateInTimeZone(new Date(), snapshot.bakery.timezone),
  })
  const analytics = roleAllows(role, 'read-analytics')
    ? await listBakeryAnalytics(store, actor)
    : null
  const report = roleAllows(role, 'read-reports')
    ? await getBakeryReport(store, actor)
    : null
  const health = await getWorkspaceHealth(async () => {
    const db = await getMongoDb()
    await db.command({ ping: 1 })
  })

  return (
    <main id="main-content">
      <span className="overline">Bakery workspace</span>
      <h1>{snapshot.bakery.name}</h1>
      <p className="muted">
        {role} · {snapshot.bakery.timezone} · {snapshot.locations.map((location) => location.city).join(', ')}
      </p>
      <section className="daily-work" aria-label="Next task">
        <div>
          <span className="overline">Up next</span>
          <h2>{task.title}</h2>
          <p>{task.note}</p>
        </div>
        <a className="df-cta" href={task.href}>{task.label} →</a>
      </section>
      <nav className="task-links" aria-label="Bakery tasks">
        <a href="#catalog"><span className="overline">{snapshot.catalog.length} products</span>{roleAllows(role, 'write-catalog') ? 'Manage products' : 'View products'} ↓</a>
        <a href="#campaigns"><span className="overline">{snapshot.campaigns.filter(c => c.status === 'draft').length} drafts</span>Plan a campaign ↓</a>
        <a href="/workspace/shop#requests"><span className="overline">Orders</span>Orders &amp; pickups →</a>
      </nav>
      {!health.ok && <p role="alert">Storage is unavailable. Check bakery support before saving changes.</p>}
      {!health.killSwitch.defaultSafe && <p role="alert">Unavailable features · {health.killSwitch.disabled.join(', ')}</p>}
      <div className="card">
        <h2>Local recommendations</h2>
        <p>Weekly goal · {snapshot.bakery.goals.weeklyOrders} orders · ${(snapshot.bakery.goals.weeklyRevenueCents / 100).toFixed(2)} in sales</p>
        <a href="/studio.html#videos">Browse bakery videos →</a>
        <a href="/studio.html#trends">Explore public trends in the demo →</a>
        <p>{snapshot.recommendations.goalNote}</p>
        {snapshot.recommendations.unavailable.map((note) => <p key={note} className="muted">{note}</p>)}
        <ul>
          {snapshot.recommendations.items.map((item) => (
            <li key={`${item.catalogItemId ?? 'sales'}-${item.name}`}>
              <strong>{item.name}</strong> · {item.salesQuantity} sold · ${(item.salesRevenueCents / 100).toFixed(2)}
              {' · '}
              {item.marginStatus === 'ok' && item.unitMarginCents != null ? `margin $${(item.unitMarginCents / 100).toFixed(2)}` : item.marginNote}
              <br />
              <span className="muted">{item.postingWindow} {item.sampleNote}</span>
            </li>
          ))}
        </ul>
      </div>
      <div id="campaigns" className="card">
        <h2>Campaign drafts</h2>
        <p>Choose a product or write your own draft. Only owners and managers can approve. Nothing is sent or posted.</p>
        <WorkspaceCampaignForm campaigns={snapshot.campaigns} catalog={snapshot.catalog} canApprove={roleAllows(role, 'approve-campaigns')} />
      </div>
      <div id="catalog" className="card">
        <h2>Catalog</h2>
        <p>Add or edit products with price, photo, daily capacity per location, lead time, and shop listing details. Listed items appear on the public request shop.</p>
        <WorkspaceCatalogForm items={snapshot.catalog} locations={snapshot.locations} canWrite={roleAllows(role, 'write-catalog')} />
      </div>
      <details>
        <summary>Sales, ads and reports</summary>
        {roleAllows(role, 'read-ads') ? (
          <WorkspaceAdsForm
            ads={snapshot.bakery.ads ?? { metaPixelId: '', googleAdsId: '', googleConversionLabel: '' }}
            adSpend={snapshot.adSpend}
            canWrite={roleAllows(role, 'write-ads')}
          />
        ) : null}
        <div className="card">
          <h2>Sales import</h2>
          <p>Import a CSV of item, quantity, revenue, and date. Rows stay inside this bakery.</p>
          <WorkspaceSalesImport rows={snapshot.sales} canImport={roleAllows(role, 'import-sales')} />
        </div>
        {report ? (
          <div className="card">
            <h2>Local bakery report</h2>
            <p>Local estimates from this bakery’s catalog, imported sales, requests, waitlists, and campaign drafts. Nothing is sent to ad platforms. Hours saved are a planning estimate, not measured bakery time.</p>
            <p>
              Item revenue ${(report.profit.itemRevenueCents / 100).toFixed(2)}
              {' · '}
              {contributionLabel(report.profit.contributionStatus, report.profit.contributionCents, report.profit.knownContributionCents)}
              {' · '}
              Ad spend ${((report.adSpend.cents ?? 0) / 100).toFixed(2)}
            </p>
            <p className="muted">{report.profit.contributionNote} {report.adSpend.note}</p>
            <p>
              Repeat customers {report.repeatSales.repeatCustomerCount}
              {' · '}
              Repeat orders {report.repeatSales.repeatOrderCount}
              {' · '}
              Lost orders {report.lostOrders.lostOrderCount}
              {' · '}
              Declined {report.lostOrders.declinedCount}
              {' · '}
              Waitlisted {report.lostOrders.waitlistedNeverConfirmedCount}
            </p>
            <p className="muted">{report.lostOrders.note} {report.repeatSales.importedSalesNote}</p>
            {report.repeatSales.customers.length > 0 ? (
              <ul>
                {report.repeatSales.customers.map((customer) => (
                  <li key={customer.email}>
                    {customer.customerNames.join(', ') || 'Repeat customer'} · {customer.email} · {customer.orderCount} confirmed or completed orders
                  </li>
                ))}
              </ul>
            ) : <p className="muted">No repeat customers on confirmed or completed requests yet.</p>}
            <p>
              Estimated hours saved {report.hoursSaved.estimatedHoursSaved}
              {' · '}
              Drafts {report.hoursSaved.campaignDraftsSaved}
              {' · '}
              Production-list dates {report.hoursSaved.productionListDates}
              {' · '}
              Completed orders {report.hoursSaved.completedOrders}
            </p>
            <p className="muted">{report.hoursSaved.formula} {report.hoursSaved.note}</p>
            {report.unavailable.map((note) => <p key={note} className="muted">{note}</p>)}
          </div>
        ) : null}
        {analytics ? (
          <div className="card">
            <h2>First-party analytics</h2>
            <p>Local events for this bakery only. Events older than {ANALYTICS_RETENTION_DAYS} days are dropped. Meta and Google tags stay off unless marketing consent is granted and this bakery stored tracking IDs.</p>
            <p>
              Page views {analytics.counts.page_view}
              {' · '}
              Onboarding {analytics.counts.onboarding_complete}
              {' · '}
              Campaign drafts {analytics.counts.campaign_draft_saved}
              {' · '}
              Orders started {analytics.counts.order_started}
              {' · '}
              Orders completed {analytics.counts.order_completed}
            </p>
            {analytics.recent.length === 0 ? <p className="muted">No bakery events recorded yet.</p> : (
              <ul>
                {analytics.recent.map((event) => (
                  <li key={`${event.createdAt}-${event.name}-${event.path}`}>
                    {event.name} · {event.surface} · {event.path}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
      </details>
      <details>
        <summary>Shop links, support and storage</summary>
        <p><a href={`/site/${snapshot.bakery.storefront.slug}`}>Open bakery site</a> · <a href={`/shop/${snapshot.bakery.storefront.slug}`}>Open public shop</a></p>
        <div className="card">
          <h2>Bakery support</h2>
          <p>Signed-in members can review local launch checks: workspace config, Mongo, kill switch, public shop and site, analytics intake, backup and restore availability, and the analytics retention window.</p>
          <p className="muted">{snapshot.usage.catalogItems} catalog items · {snapshot.requests.length} requests · {snapshot.requests.filter((request) => request.status === 'waitlisted').length} waitlists</p>
          <p><a href="/workspace/support">Open bakery support</a></p>
        </div>
        <div className="card">
          <h2>Usage and monitoring</h2>
          <p>
            Store: {health.ok ? 'reachable' : 'unavailable'} · {snapshot.usage.catalogItems} catalog items · {snapshot.usage.campaignDrafts} drafts · {snapshot.usage.salesRows} sales rows · {snapshot.usage.photoCount} photos ({snapshot.usage.photoBytes} bytes)
          </p>
          <p className="muted">Estimated stored data: {snapshot.usage.estimatedStoredBytes} bytes. {snapshot.usage.costNote}</p>
          <p className="muted">
            Launch kill switch: {health.killSwitch.defaultSafe ? 'default safe (all listed surfaces available)' : `disabled ${health.killSwitch.disabled.join(', ')}`}
          </p>
        </div>
      </details>
      {roleAllows(role, 'export-bakery') || roleAllows(role, 'preview-restore-bakery') ? (
        <details>
          <summary>Backup and privacy</summary>
          {roleAllows(role, 'export-bakery') ? <p><a href="/api/workspace/export">Download bakery privacy export JSON</a></p> : null}
          {roleAllows(role, 'preview-restore-bakery') ? (
            <WorkspaceBakeryRestoreForm
              bakerySlug={snapshot.bakery.storefront.slug}
              canPreview={roleAllows(role, 'preview-restore-bakery')}
              canRestore={roleAllows(role, 'restore-bakery')}
            />
          ) : null}
          {roleAllows(role, 'export-bakery') ? (
            <div className="card">
              <WorkspaceBakeryDeletionForm bakerySlug={snapshot.bakery.storefront.slug} canDelete={roleAllows(role, 'delete-bakery')} />
            </div>
          ) : null}
        </details>
      ) : null}
    </main>
  )
}
