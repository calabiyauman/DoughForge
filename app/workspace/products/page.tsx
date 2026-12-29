import { TrendIdeas } from '@/components/workspace/ideas/TrendIdeas'
import { WorkspaceCatalogForm } from '@/components/workspace/WorkspaceCatalogForm'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { openWorkspacePage } from '@/lib/workspace/page'

export const dynamic = 'force-dynamic'

export default async function ProductsPage() {
  if (!isWorkspaceConfigured()) return null
  const { snapshot, role } = await openWorkspacePage('/workspace/products')
  return (
    <main id="main-content">
      <h1>Products</h1>
      <p>What you sell, what it costs and how many you can make. <a href={`/shop/${snapshot.bakery.storefront.slug}`}>See your public shop</a></p>
      <div className="card">
        <WorkspaceCatalogForm
          items={snapshot.catalog} locations={snapshot.locations} canWrite={roleAllows(role, 'write-catalog')} campaignsHref="/workspace/campaigns"
        />
      </div>
      {!snapshot.catalog.length && roleAllows(role, 'write-catalog') ? <TrendIdeas purpose="product" title="Product ideas" intro="Start with something people are interested in right now." /> : null}
    </main>
  )
}
