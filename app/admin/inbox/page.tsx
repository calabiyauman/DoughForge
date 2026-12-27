import { AdminInbox } from '@/components/adminInbox/AdminInbox'
import { InboxSetup } from '@/components/adminInbox/InboxSetup'
import { requireSiteOwner } from '@/lib/admin/access'
import { adminInboxConfig } from '@/lib/adminInbox/config'

export const dynamic = 'force-dynamic'

// Checks first, so the title isn't in the 404 everyone else gets.
export async function generateMetadata() {
  await requireSiteOwner()
  return { title: 'Email | DoughForge admin', robots: { index: false, follow: false } }
}

export default async function AdminInboxPage() {
  await requireSiteOwner()
  const config = adminInboxConfig()
  return (
    <>
      <h1>Email</h1>
      {/* Only the address goes to the browser. The key stays on the server. */}
      {config.state === 'ready' ? <AdminInbox address={config.address} /> : <InboxSetup config={config} />}
    </>
  )
}
