import { ConnectFirst } from '@/components/workspace/social/ConnectFirst'
import { Inbox } from '@/components/workspace/social/Inbox'
import { bakeryConnections } from '@/lib/connections/server'
import { importInboxHistory } from '@/lib/social/history'
import { listInbox } from '@/lib/social/inbox'
import { connectedPage } from '@/lib/social/page'
import { openSocial } from '@/lib/social/posts'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { locationLabel } from '@/lib/workspace/locations'
import { openWorkspacePage } from '@/lib/workspace/page'
import { calendarDateInTimeZone } from '@/lib/workspace/service'

export const dynamic = 'force-dynamic'
export const maxDuration = 45

export default async function InboxPage() {
  if (!isWorkspaceConfigured()) return null
  const { actor, store, snapshot, role } = await openWorkspacePage('/workspace/inbox')
  const owner = roleAllows(role, 'manage-connections')
  const { bakery } = snapshot
  const connections = owner ? await bakeryConnections() : null
  const page = connections ? await connectedPage(connections, bakery.id) : null
  if (connections && page?.messaging) await importInboxHistory(connections, bakery.id, actor.userId).catch(() => undefined)
  const listed = connections && page?.messaging ? await listInbox(await openSocial(store, connections, actor, bakery.id)) : null
  return (
    <main id="main-content">
      <h1>Inbox</h1>
      <p>Answer Messenger and Instagram messages from customers and turn them into orders. You approve every reply.</p>
      {listed ? (
        <Inbox
          bakeryId={bakery.id} initial={listed.conversations} more={listed.more} timeZone={bakery.timezone} today={calendarDateInTimeZone(new Date(), bakery.timezone)}
          products={snapshot.catalog.map(({ id, name, priceCents }) => ({ id, name, priceCents }))}
          locations={snapshot.locations.map(location => ({ id: location.id, name: locationLabel(location) }))}
        />
      ) : (
        <ConnectFirst owner={owner}>
          {page ? 'Reconnect your Facebook Page and allow messages to use the inbox.' : 'Connect your bakery’s Facebook Page to receive Messenger and Instagram messages here.'}
        </ConnectFirst>
      )}
    </main>
  )
}
