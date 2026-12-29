import { redirect } from 'next/navigation'
import { inviteStore } from '@/lib/admin/invites'
import { placesEnabled } from '@/lib/google-places/client'
import { getMongoDb } from '@/lib/workspace/mongo'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { getWorkspaceSnapshot } from '@/lib/workspace/service'
import { isKillSwitchSurfaceDisabled, killSwitchMessage } from '@/lib/workspace/killSwitch'
import { BakeryPicture } from '@/components/workspace/BakeryPicture'
import { WorkspaceOnboardingForm } from '@/components/workspace/WorkspaceOnboardingForm'

export const dynamic = 'force-dynamic'

async function invitedBakery(userId: string): Promise<string> {
  try {
    return (await inviteStore(await getMongoDb()).joinedAs(userId))?.bakeryName.slice(0, 80) ?? ''
  } catch {
    return ''
  }
}

export default async function OnboardingPage() {
  if (!isWorkspaceConfigured()) return null

  const actor = await getWorkspaceActor()
  if (!actor) redirect('/sign-in?next=/workspace/onboarding')
  const store = await getMongoWorkspaceStore()
  const snapshot = await getWorkspaceSnapshot(store, actor)
  const newOnboardingDisabled = !snapshot && isKillSwitchSurfaceDisabled('new-onboarding')

  return (
    <main id="main-content">
      <h1>{snapshot ? 'Bakery profile' : 'Set up your bakery'}</h1>
      {newOnboardingDisabled ? (
        <p>{killSwitchMessage('new-onboarding')} If you already have a bakery, you can still open your workspace.</p>
      ) : snapshot && !roleAllows(snapshot.membership.role, 'update-bakery') ? (
        <p>Only bakery owners and managers can change the bakery’s name, picture, locations, hours and goals.</p>
      ) : (
        <>
          <p>{snapshot ? 'Your name, picture, locations, hours and weekly goals.' : 'A few short steps. You can change any of it later.'}</p>
          {snapshot ? <BakeryPicture name={snapshot.bakery.name} logoId={snapshot.bakery.logoId ?? ''} /> : null}
          <WorkspaceOnboardingForm initial={snapshot} invitedName={snapshot ? '' : await invitedBakery(actor.userId)} places={!snapshot && placesEnabled()}
            websiteImport={!isKillSwitchSurfaceDisabled('website-import')} />
        </>
      )}
    </main>
  )
}
