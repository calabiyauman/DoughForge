import { ChatButtonSetting } from '@/components/workspace/ChatButtonSetting'
import { PaymentHandlesForm } from '@/components/workspace/PaymentHandlesForm'
import { WorkspaceStorefrontForm } from '@/components/workspace/WorkspaceStorefrontForm'
import { isFacebook } from '@/lib/connections/meta'
import { bakeryConnections } from '@/lib/connections/server'
import { savedPaymentHandles } from '@/lib/payments/handles'
import { chatButtonOn, chatLinksFor } from '@/lib/social/chat'
import { connectedPage } from '@/lib/social/page'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { openWorkspacePage } from '@/lib/workspace/page'
import { orderEmailConfig } from '@/lib/orderEmail/config'

export const dynamic = 'force-dynamic'

async function chatState(bakeryId: string) {
  try {
    const connections = await bakeryConnections()
    if (!connections.vault || !isFacebook(connections.providers.facebook)) return null
    return { ready: chatLinksFor(await connectedPage(connections, bakeryId)).length > 0 }
  } catch {
    return null
  }
}

export default async function ShopSettingsPage() {
  if (!isWorkspaceConfigured()) return null
  const { snapshot: { bakery, locations }, role } = await openWorkspacePage('/workspace/shop/settings')
  const canWrite = roleAllows(role, 'update-storefront')
  const chat = canWrite ? await chatState(bakery.id) : null
  const emailReady = Boolean(orderEmailConfig())
  const remindersReady = emailReady && Boolean(process.env.CRON_SECRET?.trim())
  return (
    <main id="main-content">
      <h1>Shop settings</h1>
      <p>How your public shop looks and when it takes requests. <a href={`/shop/${bakery.storefront.slug}`}>See your public shop</a></p>
      <div className="card">
        <WorkspaceStorefrontForm settings={bakery.storefront} locations={locations} canWrite={canWrite} emailReady={emailReady} remindersReady={remindersReady} />
      </div>
      {canWrite ? (
        <section className="card" id="payments" aria-labelledby="payments-heading">
          <h2 id="payments-heading">Venmo and Cash App</h2>
          <PaymentHandlesForm bakeryId={bakery.id} handles={savedPaymentHandles(bakery.payments)} />
        </section>
      ) : null}
      {chat ? (
        <section className="card" id="chat" aria-labelledby="chat-heading">
          <h2 id="chat-heading">Messenger chat button</h2>
          <ChatButtonSetting bakeryId={bakery.id} on={chatButtonOn(bakery)} ready={chat.ready} canWrite={roleAllows(role, 'manage-connections')} />
        </section>
      ) : null}
    </main>
  )
}
