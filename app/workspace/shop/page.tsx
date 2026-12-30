import { WorkspaceRequestInbox } from '@/components/workspace/WorkspaceRequestInbox'
import { orderEmails } from '@/lib/orderEmail/server'
import { listOrderEmails } from '@/lib/orderEmail/service'
import { orderLinkKeys, staffPayments } from '@/lib/payments/orderStatus'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { openWorkspacePage } from '@/lib/workspace/page'

export const dynamic = 'force-dynamic'

export default async function WorkspaceShopPage() {
  if (!isWorkspaceConfigured()) return null
  const { snapshot, role } = await openWorkspacePage('/workspace/shop')
  const emails = await orderEmails()
  const emailResults = await listOrderEmails(emails, snapshot.bakery.id)
  return (
    <main id="main-content">
      <h1>Requests and pickups</h1>
      <p>Answer new requests and keep track of what’s coming up. <a href={`/shop/${snapshot.bakery.storefront.slug}`}>See your public shop</a></p>
      <div className="card" id="requests">
        <WorkspaceRequestInbox
          requests={snapshot.requests}
          canWrite={roleAllows(role, 'write-requests')}
          canMarkReady={roleAllows(role, 'mark-orders-ready')}
          emailOn={emails.channel !== null}
          emailResults={emailResults}
          invoices={snapshot.invoices}
          payments={roleAllows(role, 'write-requests') ? staffPayments(snapshot.bakery, snapshot.requests, snapshot.invoices, orderLinkKeys()) : undefined}
        />
      </div>
    </main>
  )
}
