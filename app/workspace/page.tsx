import { redirect } from 'next/navigation'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getWorkspaceActor } from '@/lib/workspace/session'

export const dynamic = 'force-dynamic'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { getWorkspaceSnapshot } from '@/lib/workspace/service'
import { WorkspaceCampaignForm } from '@/components/workspace/WorkspaceCampaignForm'

export default async function WorkspacePage() {
  if (!isWorkspaceConfigured()) return null

  const actor = await getWorkspaceActor()
  if (!actor) redirect('/sign-in?next=/workspace')

  const store = await getMongoWorkspaceStore()
  const snapshot = await getWorkspaceSnapshot(store, actor)
  if (!snapshot || !snapshot.bakery.onboardingComplete) {
    redirect('/workspace/onboarding')
  }

  return (
    <main>
      <h1>{snapshot.bakery.name}</h1>
      <p className="muted">
        {snapshot.membership.role} · {snapshot.bakery.timezone} · {snapshot.locations.map((location) => location.city).join(', ')}
      </p>
      <div className="card">
        <h2>Campaign drafts</h2>
        <p>Drafts stay on the server and remain available after you sign out and back in. Approving is not part of this milestone, and nothing is sent.</p>
        <WorkspaceCampaignForm campaigns={snapshot.campaigns} />
      </div>
    </main>
  )
}
