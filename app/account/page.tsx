import { redirect } from 'next/navigation'
import { AppChrome } from '@/components/brand/AppChrome'
import { WorkspaceSignOut } from '@/components/workspace/WorkspaceSignOut'
import { workspaceStyles } from '@/components/workspace/workspace.css'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getWorkspaceActor } from '@/lib/workspace/session'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Your account | DoughForge', robots: { index: false, follow: false } }

// Shows people only their own details.
export default async function AccountPage() {
  const actor = isWorkspaceConfigured() ? await getWorkspaceActor() : null
  if (!actor) redirect('/sign-in?next=/account')
  return (
    <AppChrome className="ws" styles={workspaceStyles} workspaceHref="/workspace" trailing={<WorkspaceSignOut />}>
      <main id="main-content">
        <h1>Your account</h1>
        <div className="card">
          <p>{actor.name}<br />{actor.email}</p>
          <p>Account ID: <code style={{ overflowWrap: 'anywhere', userSelect: 'all' }}>{actor.userId}</code></p>
          <p className="muted">DoughForge support may ask for this ID. It isn’t a password and can’t be used to sign in.</p>
        </div>
      </main>
    </AppChrome>
  )
}
