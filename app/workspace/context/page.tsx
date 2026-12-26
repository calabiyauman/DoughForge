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
      <h1>AI account context</h1>
      <p>Import bakery operations context from a ChatGPT, Claude, or Gemini export. Official AI sign-in cannot read those chats, so the bakery uploads its own export or pastes notes. Preview comes first.</p>
      {roleAllows(role, 'read-ai-context') ? (
        <WorkspaceAiContextForm
          pack={snapshot.aiContext}
          canWrite={roleAllows(role, 'write-ai-context')}
        />
      ) : (
        <p>Your bakery role cannot read imported AI context.</p>
      )}
    </main>
  )
}
