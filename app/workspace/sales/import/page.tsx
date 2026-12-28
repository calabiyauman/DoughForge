import { WorkspaceSalesImport } from '@/components/workspace/WorkspaceSalesImport'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { openWorkspacePage } from '@/lib/workspace/page'

export const dynamic = 'force-dynamic'

export default async function SalesImportPage() {
  if (!isWorkspaceConfigured()) return null
  const { snapshot, role } = await openWorkspacePage('/workspace/sales/import')
  return (
    <main id="main-content">
      <h1>Import sales</h1>
      <p>Upload a CSV file from your register or a spreadsheet. You check everything before it’s saved.</p>
      <div className="card">
        <WorkspaceSalesImport rows={snapshot.sales} locations={snapshot.locations} timezone={snapshot.bakery.timezone} canImport={roleAllows(role, 'import-sales')} />
      </div>
    </main>
  )
}
