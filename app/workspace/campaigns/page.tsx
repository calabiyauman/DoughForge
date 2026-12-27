import { WorkspaceCampaignForm } from '@/components/workspace/WorkspaceCampaignForm'
import { Recommendations } from '@/components/workspace/WorkspaceOverview'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { openWorkspacePage } from '@/lib/workspace/page'

export const dynamic = 'force-dynamic'

export default async function CampaignsPage() {
  if (!isWorkspaceConfigured()) return null
  const { snapshot, role } = await openWorkspacePage('/workspace/campaigns')
  const canApprove = roleAllows(role, 'approve-campaigns')
  return (
    <main id="main-content">
      <h1>Campaigns</h1>
      <p>Write posts and emails to use yourself. Nothing is posted or sent from here.{canApprove ? '' : ' An owner or manager approves each draft.'}</p>
      <div className="card">
        <WorkspaceCampaignForm campaigns={snapshot.campaigns} catalog={snapshot.catalog} canApprove={canApprove} productsHref="/workspace/products" />
      </div>
      <div className="card">
        <h2>Ideas from your sales</h2>
        {snapshot.recommendations.items.length ? <Recommendations recommendations={snapshot.recommendations} /> : (
          <p>Once you have <a href="/workspace/products">products</a> and <a href="/workspace/sales/import">imported sales</a>, you’ll see what sells best and when to post about it.</p>
        )}
      </div>
    </main>
  )
}
