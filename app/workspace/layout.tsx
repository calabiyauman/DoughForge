import { redirect } from 'next/navigation'
import { isWorkspaceConfigured } from '@/lib/workspace/config'

export const dynamic = 'force-dynamic'
import { getWorkspaceActor } from '@/lib/workspace/session'
import { workspaceStyles } from '@/components/workspace/workspace.css'
import { WorkspaceSignOut } from '@/components/workspace/WorkspaceSignOut'

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  if (!isWorkspaceConfigured()) {
    return (
      <main className="ws">
        <style>{workspaceStyles}</style>
        <header><strong>DoughForge</strong><a href="/">Back to demo</a></header>
        <main>
          <h1>Workspace unavailable</h1>
          <p>The bakery workspace fails closed until MONGODB_URI, MONGODB_DB, and BETTER_AUTH_SECRET are set.</p>
        </main>
      </main>
    )
  }

  const actor = await getWorkspaceActor()
  if (!actor) {
    redirect('/sign-in?next=/workspace')
  }

  return (
    <div className="ws">
      <style>{workspaceStyles}</style>
      <header>
        <strong>DoughForge workspace</strong>
        <div>
          <a href="/workspace">Home</a>
          {' · '}
          <a href="/cutter">Cookie cutter</a>
          {' · '}
          <WorkspaceSignOut />
        </div>
      </header>
      {children}
    </div>
  )
}
