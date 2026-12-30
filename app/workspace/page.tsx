import { redirect } from 'next/navigation'
import { TrendIdeas } from '@/components/workspace/ideas/TrendIdeas'
import { GettingStarted } from '@/components/workspace/home/GettingStarted'
import { setupHref } from '@/lib/workspace/setupGuide'
import { setupWaiting } from '@/lib/workspace/setupStore'
import { MovedSections } from '@/components/workspace/home/MovedSections'
import styles from '@/components/workspace/home/home.module.css'
import { AssistantSurface } from '@/components/workspace/assistant/AssistantSurface'
import { Today } from '@/components/workspace/WorkspaceOverview'
import { FacebookSummary } from '@/components/workspace/social/Engagement'
import { assistantAccess } from '@/lib/assistant/access'
import { bakeryConnections } from '@/lib/connections/server'
import { connectedPage } from '@/lib/social/page'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { greeting, todayItems } from '@/lib/workspace/dailyWork'
import { openWorkspacePage } from '@/lib/workspace/page'
import { calendarDateInTimeZone } from '@/lib/workspace/service'

export const dynamic = 'force-dynamic'

export default async function WorkspacePage() {
  if (!isWorkspaceConfigured()) return null
  const { actor, store, snapshot, role } = await openWorkspacePage('/workspace')
  const setup = await setupWaiting(store, actor).catch(() => null)
  if (setup) redirect(setupHref(setup.next ?? 'sales'))
  const { bakery, catalog } = snapshot
  const now = new Date()
  const items = todayItems({ ...snapshot, role, today: calendarDateInTimeZone(now, bakery.timezone) })
  // Today and the menu keep working when the assistant can't be checked.
  const access = await assistantAccess(store, actor).catch(() => {
    console.error('The home page has no assistant: its access could not be checked.')
    return null
  })
  const newBakery = catalog.length === 0
  const facebook = roleAllows(role, 'manage-connections') ? await bakeryConnections().then(async connections => {
    const page = await connectedPage(connections, bakery.id)
    return page && { page, unread: page.messaging ? await connections.social?.unread(bakery.id) ?? 0 : 0 }
  }).catch(() => null) : null

  return (
    <main id="main-content" className={styles.home}>
      <MovedSections />
      <h1>{greeting(now, bakery.timezone)}, {bakery.name}</h1>
      {newBakery && !items.length ? null : <Today items={items} />}
      {facebook ? <FacebookSummary bakeryId={bakery.id} page={facebook.page} unread={facebook.unread} timeZone={bakery.timezone} /> : null}
      {newBakery ? <GettingStarted canAdd={roleAllows(role, 'write-catalog')} canImport={roleAllows(role, 'update-bakery')} canAsk={access?.allowed === true} /> : null}
      <section id="ask" aria-label="Assistant" data-assistant={access?.allowed && access.view.state === 'ready' ? 'ready' : undefined}>
        {access?.allowed ? <AssistantSurface view={access.view} newBakery={newBakery} /> : (
          <div className="card" role="status">
            <p><strong>The assistant isn’t available right now.</strong></p>
            <p>Your saved chats are kept, and everything else in your workspace works as usual. Try again later.</p>
          </div>
        )}
      </section>
      {newBakery && roleAllows(role, 'write-catalog') ? <TrendIdeas purpose="product" title="Ideas to start with" intro="These come from what people are reading and posting about, so you can get going before you import sales." /> : null}
    </main>
  )
}
