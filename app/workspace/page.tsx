import { redirect } from 'next/navigation'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getWorkspaceActor } from '@/lib/workspace/session'
import { getMongoDb } from '@/lib/workspace/mongo'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { getWorkspaceHealth } from '@/lib/workspace/health'
import { getWorkspaceSnapshot } from '@/lib/workspace/service'
import { WorkspaceCampaignForm } from '@/components/workspace/WorkspaceCampaignForm'
import { WorkspaceCatalogForm } from '@/components/workspace/WorkspaceCatalogForm'
import { WorkspaceSalesImport } from '@/components/workspace/WorkspaceSalesImport'

export const dynamic = 'force-dynamic'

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
  const health = await getWorkspaceHealth(async () => {
    const db = await getMongoDb()
    await db.command({ ping: 1 })
  })

  return (
    <main>
      <h1>{snapshot.bakery.name}</h1>
      <p className="muted">
        {role} · {snapshot.bakery.timezone} · {snapshot.locations.map((location) => location.city).join(', ')}
      </p>
      <p className="muted">
        Goals: {snapshot.bakery.goals.weeklyOrders} orders / ${(snapshot.bakery.goals.weeklyRevenueCents / 100).toFixed(2)} per week
        {' · '}
        Default lead time {snapshot.bakery.defaultLeadTimeHours} hours
      </p>
      {snapshot.bakery.voiceSample ? <p className="muted">Voice sample: {snapshot.bakery.voiceSample}</p> : null}
      <div className="card">
        <h2>Usage and monitoring</h2>
        <p>
          Store: {health.ok ? 'reachable' : 'unavailable'} · {snapshot.usage.catalogItems} catalog items · {snapshot.usage.campaignDrafts} drafts · {snapshot.usage.salesRows} sales rows · {snapshot.usage.photoCount} photos ({snapshot.usage.photoBytes} bytes)
        </p>
        <p className="muted">Estimated stored data: {snapshot.usage.estimatedStoredBytes} bytes. {snapshot.usage.costNote}</p>
      </div>
      <p><a href={`/site/${snapshot.bakery.storefront.slug}`}>Open bakery site</a> · <a href={`/shop/${snapshot.bakery.storefront.slug}`}>Open public shop</a> · <a href="/workspace/shop">Edit shop and reservations</a> · <a href="/workspace/kitchen">Kitchen inventory</a> · <a href="/workspace/site">Edit bakery site</a></p>
      <div className="card">
        <h2>Local recommendations</h2>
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
      <div className="card">
        <h2>Catalog</h2>
        <p>Add or edit products with price, photo, daily capacity, lead time, and shop listing details. Listed items appear on the public request shop.</p>
        <WorkspaceCatalogForm items={snapshot.catalog} canWrite={roleAllows(role, 'write-catalog')} />
      </div>
      <div className="card">
        <h2>Sales import</h2>
        <p>Import a CSV of item, quantity, revenue, and date. Rows stay inside this bakery.</p>
        <WorkspaceSalesImport rows={snapshot.sales} canImport={roleAllows(role, 'import-sales')} />
      </div>
      <div className="card">
        <h2>Campaign drafts</h2>
        <p>Drafts stay on the server and remain available after you sign out and back in. Owners and managers can approve a draft. Approval does not send, post, or bill.</p>
        <WorkspaceCampaignForm campaigns={snapshot.campaigns} catalog={snapshot.catalog} canApprove={roleAllows(role, 'approve-campaigns')} />
      </div>
      {roleAllows(role, 'export-bakery') ? <p><a href="/api/workspace/export">Download bakery backup JSON</a></p> : null}
    </main>
  )
}
