import { KitchenHistory } from '@/components/workspace/WorkspaceKitchenForm'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { openWorkspacePage } from '@/lib/workspace/page'

export const dynamic = 'force-dynamic'

export default async function StockHistoryPage() {
  if (!isWorkspaceConfigured()) return null
  const { snapshot } = await openWorkspacePage('/workspace/kitchen/history')
  return (
    <main id="main-content">
      <h1>Stock history</h1>
      <p>Every delivery, waste record and stock correction.</p>
      <div className="card"><KitchenHistory events={snapshot.inventoryEvents} /></div>
    </main>
  )
}
