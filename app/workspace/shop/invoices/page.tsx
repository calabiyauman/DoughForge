import { WorkspaceInvoiceList } from '@/components/workspace/WorkspaceInvoiceList'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { openWorkspacePage } from '@/lib/workspace/page'

export const dynamic = 'force-dynamic'

export default async function InvoicesPage() {
  if (!isWorkspaceConfigured()) return null
  const { snapshot, role } = await openWorkspacePage('/workspace/shop/invoices')
  return (
    <main id="main-content">
      <h1>Invoices and deposits</h1>
      <p>Keep track of money you’ve received outside DoughForge. Recording a deposit doesn’t charge anyone’s card.</p>
      <div className="card">
        <WorkspaceInvoiceList invoices={snapshot.invoices} canWrite={roleAllows(role, 'write-invoices')} />
      </div>
    </main>
  )
}
