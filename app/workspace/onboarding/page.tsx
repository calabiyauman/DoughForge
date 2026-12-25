import { redirect } from 'next/navigation'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getWorkspaceActor } from '@/lib/workspace/session'

export const dynamic = 'force-dynamic'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { getWorkspaceSnapshot } from '@/lib/workspace/service'
import { WorkspaceOnboardingForm } from '@/components/workspace/WorkspaceOnboardingForm'

export default async function OnboardingPage() {
  if (!isWorkspaceConfigured()) return null

  const actor = await getWorkspaceActor()
  if (!actor) redirect('/sign-in?next=/workspace/onboarding')
  const store = await getMongoWorkspaceStore()
  const snapshot = await getWorkspaceSnapshot(store, actor)

  return (
    <main>
      <h1>Bakery onboarding</h1>
      <p>Save the bakery name, timezone, locations, hours, tone, and branding. You can start from the Kay & Rose pilot fixture, which is sample data only.</p>
      <WorkspaceOnboardingForm initial={snapshot} />
    </main>
  )
}
