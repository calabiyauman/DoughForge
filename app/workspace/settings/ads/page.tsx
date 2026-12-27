import { WorkspaceAdsForm } from '@/components/workspace/WorkspaceAdsForm'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { openWorkspacePage } from '@/lib/workspace/page'

export const dynamic = 'force-dynamic'

export default async function AdsPage() {
  if (!isWorkspaceConfigured()) return null
  const { snapshot, role } = await openWorkspacePage('/workspace/settings/ads')
  return (
    <main id="main-content">
      <h1>Ads tracking</h1>
      <p>Only needed if you run ads on Facebook, Instagram or Google.</p>
      {roleAllows(role, 'read-ads') ? (
        <WorkspaceAdsForm
          ads={snapshot.bakery.ads ?? { metaPixelId: '', googleAdsId: '', googleConversionLabel: '' }}
          adSpend={snapshot.adSpend}
          canWrite={roleAllows(role, 'write-ads')}
        />
      ) : <p>Your role can’t see ads tracking.</p>}
    </main>
  )
}
