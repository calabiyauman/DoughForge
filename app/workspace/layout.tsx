import { redirect } from 'next/navigation'
import { Suspense } from 'react'
import { FirstPartyAnalyticsBeacon } from '@/components/analytics/FirstPartyAnalyticsBeacon'
import { AppChrome } from '@/components/brand/AppChrome'
import { AskButton } from '@/components/workspace/assistant/AskButton'
import { SetupGuide } from '@/components/workspace/setup/SetupGuide'
import { AdminLink } from '@/components/workspace/shell/AdminLink'
import { SignedInShell } from '@/components/workspace/shell/SignedInShell'
import { workspaceStyles } from '@/components/workspace/workspace.css'
import { reconnectNotices, type ReconnectNotice } from '@/lib/connections/reconnect'
import { connectionStore } from '@/lib/connections/store'
import { isSiteOwner } from '@/lib/earlyAccess/gate'
import { roleAllows } from '@/lib/workspace/authorization'
import { getMongoDb } from '@/lib/workspace/mongo'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { getWorkspaceActor } from '@/lib/workspace/session'
import { setupWaiting } from '@/lib/workspace/setupStore'

export const dynamic = 'force-dynamic'
export const metadata = {
  title: 'Bakery workspace | DoughForge',
  description: 'Your bakery’s orders, kitchen, products and assistant.',
}

// Only for the menu, from the same default membership every page uses. Errors here would skip
// the workspace's own error page, so a paused bakery or a lost connection just hides the menu.
async function menuBakery(userId: string) {
  try {
    const store = await getMongoWorkspaceStore()
    const [membership] = await store.findMembershipsByUser(userId)
    const bakery = membership && await store.getBakery(membership.bakeryId)
    return bakery?.onboardingComplete ? { id: bakery.id, timeZone: bakery.timezone, name: bakery.name, logoId: bakery.logoId, role: membership.role } : null
  } catch {
    return null
  }
}

// Only the owner can reconnect, so only the owner is reminded.
async function ownerNotices(bakery: NonNullable<Awaited<ReturnType<typeof menuBakery>>>): Promise<ReconnectNotice[]> {
  if (!roleAllows(bakery.role, 'manage-connections')) return []
  try {
    return reconnectNotices(await connectionStore(await getMongoDb()).list(bakery.id))
  } catch {
    return []
  }
}

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  if (!isWorkspaceConfigured()) {
    return (
      <AppChrome className="ws" styles={workspaceStyles} footerNote="">
        <main id="main-content">
          <h1>Workspace unavailable</h1>
          <p>Your workspace isn’t available right now. Please try again later.</p>
          <p><a href="/demo">Try the demo</a> · <a href="/shop">Visit the sample shop</a></p>
        </main>
      </AppChrome>
    )
  }

  const actor = await getWorkspaceActor()
  if (!actor) {
    redirect('/sign-in?next=/workspace')
  }

  const found = await menuBakery(actor.userId)
  const bakery = found && { name: found.name, logoId: found.logoId, role: found.role }
  const setup = bakery ? await getMongoWorkspaceStore().then(store => setupWaiting(store, actor)).catch(() => null) : null
  const notices = found ? await ownerNotices(found) : []
  return (
    <SignedInShell bakery={bakery} notices={notices} timeZone={found?.timeZone} admin={isSiteOwner(actor.userId) ? <AdminLink /> : null}>
      <FirstPartyAnalyticsBeacon path="/workspace" surface="workspace" />
      {setup ? <Suspense fallback={null}><SetupGuide initial={setup} /></Suspense> : null}
      {children}
      {setup ? null : <Suspense fallback={null}><AskButton actor={actor} /></Suspense>}
    </SignedInShell>
  )
}
