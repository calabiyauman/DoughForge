import { redirect } from 'next/navigation'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { getWorkspaceSnapshot } from '@/lib/workspace/service'
import { WorkspaceAiContextForm } from '@/components/workspace/WorkspaceAiContextForm'

export const dynamic = 'force-dynamic'

export default async function WorkspaceAiContextPage() {
  if (!isWorkspaceConfigured()) return null

  const actor = await getWorkspaceActor()
  if (!actor) redirect('/sign-in?next=/workspace/context')

  const store = await getMongoWorkspaceStore()
  const snapshot = await getWorkspaceSnapshot(store, actor)
  if (!snapshot || !snapshot.bakery.onboardingComplete) {
    redirect('/workspace/onboarding')
  }

  const role = snapshot.membership.role

  return (
    <main id="main-content">
      <h1>Bakery notes</h1>
      <p>Bring in notes about your bakery, or conversations you’ve had with ChatGPT, Claude or Gemini. You see what we found before anything is saved.</p>
      {roleAllows(role, 'read-ai-context') ? (
        <WorkspaceAiContextForm
          pack={snapshot.aiContext}
          canWrite={roleAllows(role, 'write-ai-context')}
        />
      ) : (
        <p>Your role can’t see bakery notes.</p>
      )}
    </main>
  )
}
