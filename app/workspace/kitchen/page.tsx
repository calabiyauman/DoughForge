import { TrendIdeas } from '@/components/workspace/ideas/TrendIdeas'
import { WorkspaceProductionList } from '@/components/workspace/WorkspaceProductionList'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { openWorkspacePage } from '@/lib/workspace/page'
import { getProductionList } from '@/lib/workspace/service'

export const dynamic = 'force-dynamic'

export default async function WorkspaceKitchenPage() {
  if (!isWorkspaceConfigured()) return null
  const { actor, store, snapshot } = await openWorkspacePage('/workspace/kitchen')
  const production = await getProductionList(store, actor)
  return (
    <main id="main-content">
      <h1>What to make</h1>
      <p>Everything on confirmed orders for the day you choose, with the ingredients your recipes need.</p>
      <div className="card">
        <WorkspaceProductionList initial={production} locations={snapshot.locations} />
      </div>
      {!production.items.length ? <TrendIdeas purpose="make" title="What else to bake" intro="Ideas from public trends for days with room in the oven." /> : null}
    </main>
  )
}
