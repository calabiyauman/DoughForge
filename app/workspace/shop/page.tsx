import { redirect } from 'next/navigation'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { getProductionList, getWorkspaceSnapshot } from '@/lib/workspace/service'
import { WorkspaceInvoiceList } from '@/components/workspace/WorkspaceInvoiceList'
import { WorkspaceProductionList } from '@/components/workspace/WorkspaceProductionList'
import { WorkspaceRequestInbox } from '@/components/workspace/WorkspaceRequestInbox'
import { WorkspaceStorefrontForm } from '@/components/workspace/WorkspaceStorefrontForm'

export const dynamic = 'force-dynamic'

export default async function WorkspaceShopPage() {
  if (!isWorkspaceConfigured()) return null

  const actor = await getWorkspaceActor()
  if (!actor) redirect('/sign-in?next=/workspace/shop')

  const store = await getMongoWorkspaceStore()
  const snapshot = await getWorkspaceSnapshot(store, actor)
  if (!snapshot || !snapshot.bakery.onboardingComplete) {
    redirect('/workspace/onboarding')
  }

  const role = snapshot.membership.role
  const shopPath = `/shop/${snapshot.bakery.storefront.slug}`
  const production = await getProductionList(store, actor)

  return (
    <main id="main-content">
      <h1>Shop and reservations</h1>
      <p>Edit the public request shop, then confirm incoming orders, manage the waitlist, record invoices, and print the production list. Customers send a request. No payment is taken on this page.</p>
      <p><a href={shopPath}>Open public shop</a> · <a href={`/site/${snapshot.bakery.storefront.slug}`}>Open bakery site</a></p>
      <div className="card">
        <h2>Public shop settings</h2>
        <WorkspaceStorefrontForm settings={snapshot.bakery.storefront} canWrite={roleAllows(role, 'update-storefront')} />
      </div>
      <div className="card">
        <h2>Incoming requests</h2>
        <WorkspaceRequestInbox requests={snapshot.requests} canWrite={roleAllows(role, 'write-requests')} />
      </div>
      <div className="card">
        <h2>Production list</h2>
        <p>Confirmed and ready orders for the selected bakery date and location. Print this list for the bake table. Recipe quantities are scaled from kitchen recipes when they exist. Waitlisted, requested, declined, and completed orders stay off the list.</p>
        <WorkspaceProductionList initial={production} locations={snapshot.locations} />
      </div>
      <div className="card">
        <h2>Invoices and deposits</h2>
        <WorkspaceInvoiceList invoices={snapshot.invoices} canWrite={roleAllows(role, 'write-invoices')} />
      </div>
    </main>
  )
}
