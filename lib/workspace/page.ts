import { redirect } from 'next/navigation'
import { getMongoWorkspaceStore } from './mongoStore'
import { getWorkspaceSnapshot } from './service'
import { getWorkspaceActor } from './session'

// What every workspace page needs before it shows anything: a signed-in person and a
// bakery that has finished setup. Access is checked again on each page, not only in the layout.
export async function openWorkspacePage(path: string) {
  const actor = await getWorkspaceActor()
  if (!actor) redirect(`/sign-in?next=${path}`)
  const store = await getMongoWorkspaceStore()
  const snapshot = await getWorkspaceSnapshot(store, actor)
  if (!snapshot || !snapshot.bakery.onboardingComplete) redirect('/workspace/onboarding')
  return { actor, store, snapshot, role: snapshot.membership.role }
}
