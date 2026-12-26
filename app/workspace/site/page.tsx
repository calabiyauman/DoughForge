import { redirect } from 'next/navigation'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { getWorkspaceSnapshot } from '@/lib/workspace/service'
import { WorkspaceSiteForm } from '@/components/workspace/WorkspaceSiteForm'

export const dynamic = 'force-dynamic'

export default async function WorkspaceSitePage() {
  if (!isWorkspaceConfigured()) return null

  const actor = await getWorkspaceActor()
  if (!actor) redirect('/sign-in?next=/workspace/site')

  const store = await getMongoWorkspaceStore()
  const snapshot = await getWorkspaceSnapshot(store, actor)
  if (!snapshot || !snapshot.bakery.onboardingComplete) {
    redirect('/workspace/onboarding')
  }

  const role = snapshot.membership.role
  const sitePath = `/site/${snapshot.bakery.storefront.slug}`

  return (
    <main id="main-content">
      <h1>Bakery site</h1>
      <p>Create a DoughForge-hosted page for hours, locations, and specials, or import cues from a public website. Import does not change the other host. No payment is taken here.</p>
      <div className="card">
        <WorkspaceSiteForm
          settings={snapshot.bakery.storefront}
          sitePath={sitePath}
          canWrite={roleAllows(role, 'update-storefront')}
        />
      </div>
    </main>
  )
}
