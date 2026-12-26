import { redirect } from 'next/navigation'
import { FirstPartyAnalyticsBeacon } from '@/components/analytics/FirstPartyAnalyticsBeacon'
import { AppChrome } from '@/components/brand/AppChrome'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getWorkspaceActor } from '@/lib/workspace/session'
import { workspaceStyles } from '@/components/workspace/workspace.css'
import { WorkspaceSignOut } from '@/components/workspace/WorkspaceSignOut'

export const dynamic = 'force-dynamic'
export const metadata = {
  title: 'Bakery workspace | DoughForge',
  description: 'Authenticated bakery workspace for shop settings, catalog, and order requests.',
}

function WorkspaceSubnav() {
  return (
    <div className="df-subnav">
      <a href="/workspace">Overview</a>
      <a href="/workspace#campaigns">Campaigns</a>
      <a href="/workspace#catalog">Products</a>
      <a href="/workspace/onboarding">Bakery profile</a>
      <a href="/workspace/shop">Orders &amp; pickup</a>
      <a href="/workspace/kitchen">Kitchen</a>
      <a href="/workspace/site">Bakery site</a>
      <a href="/workspace/context">Bakery notes</a>
      <a href="/workspace/support">Support</a>
    </div>
  )
}

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  if (!isWorkspaceConfigured()) {
    return (
      <AppChrome className="ws" styles={workspaceStyles} footerNote="Workspace stays closed until required environment names are set.">
        <main id="main-content">
          <h1>Workspace unavailable</h1>
          <p>The bakery workspace fails closed until MONGODB_URI, MONGODB_DB, and BETTER_AUTH_SECRET are set.</p>
          <p><a href="/studio.html">Open the bakery studio</a> · <a href="/shop">Visit the sample shop</a></p>
        </main>
      </AppChrome>
    )
  }

  const actor = await getWorkspaceActor()
  if (!actor) {
    redirect('/sign-in?next=/workspace')
  }

  return (
    <AppChrome
      className="ws"
      styles={workspaceStyles}
      workspaceHref="/workspace"
      trailing={<WorkspaceSignOut />}
      subnav={<WorkspaceSubnav />}
      footerNote="Authenticated bakery workspace"
    >
      <FirstPartyAnalyticsBeacon path="/workspace" surface="workspace" />
      {children}
    </AppChrome>
  )
}
