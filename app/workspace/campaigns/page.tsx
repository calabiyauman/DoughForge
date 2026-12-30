import { TrendIdeas } from '@/components/workspace/ideas/TrendIdeas'
import { StudioImport } from '@/components/workspace/marketing/StudioImport'
import { WorkspaceCampaignForm } from '@/components/workspace/WorkspaceCampaignForm'
import { Recommendations } from '@/components/workspace/WorkspaceOverview'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { libraryPhotos } from '@/lib/workspace/marketing'
import { openWorkspacePage } from '@/lib/workspace/page'
import { calendarDateInTimeZone } from '@/lib/workspace/service'

export const dynamic = 'force-dynamic'

export default async function CampaignsPage() {
  if (!isWorkspaceConfigured()) return null
  const { snapshot, role } = await openWorkspacePage('/workspace/campaigns')
  const { bakery, campaigns, ideas, membership } = snapshot
  const canApprove = roleAllows(role, 'approve-campaigns')
  return (
    <main id="main-content">
      <h1>Campaigns</h1>
      <p>Write posts and emails, and pick a day for each. DoughForge doesn’t post to Facebook or Instagram, so when it’s time, copy the text and post it yourself.{canApprove ? '' : ' An owner or manager approves each draft.'}</p>
      {roleAllows(role, 'update-bakery') ? <StudioImport bakeryId={bakery.id} hasLogo={!!bakery.logoId} campaigns={campaigns} ideas={ideas} /> : null}
      <div className="card">
        <WorkspaceCampaignForm
          campaigns={campaigns} catalog={snapshot.catalog} photos={libraryPhotos(snapshot)} bakery={bakery.name} userId={membership.userId}
          today={calendarDateInTimeZone(new Date(), bakery.timezone)} canApprove={canApprove} productsHref="/workspace/products"
        />
      </div>
      {snapshot.recommendations.items.length ? (
        <div className="card">
          <h2>Ideas from your sales</h2>
          <Recommendations recommendations={snapshot.recommendations} reportsHref="/workspace/sales" />
        </div>
      ) : null}
      {!snapshot.recommendations.sales.rows ? <TrendIdeas purpose="post" title="Post ideas" intro="Here’s what people are reading and posting about. Pick one to start a draft." /> : null}
    </main>
  )
}
