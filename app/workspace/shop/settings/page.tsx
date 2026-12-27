import { WorkspaceStorefrontForm } from '@/components/workspace/WorkspaceStorefrontForm'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { openWorkspacePage } from '@/lib/workspace/page'

export const dynamic = 'force-dynamic'

export default async function ShopSettingsPage() {
  if (!isWorkspaceConfigured()) return null
  const { snapshot, role } = await openWorkspacePage('/workspace/shop/settings')
  return (
    <main id="main-content">
      <h1>Shop settings</h1>
      <p>How your public shop looks and when it takes requests. <a href={`/shop/${snapshot.bakery.storefront.slug}`}>See your public shop</a></p>
      <div className="card">
        <WorkspaceStorefrontForm settings={snapshot.bakery.storefront} canWrite={roleAllows(role, 'update-storefront')} />
      </div>
    </main>
  )
}
