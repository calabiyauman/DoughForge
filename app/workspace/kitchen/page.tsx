import { redirect } from 'next/navigation'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { calendarDateInTimeZone, getWorkspaceSnapshot } from '@/lib/workspace/service'
import { WorkspaceKitchenForm } from '@/components/workspace/WorkspaceKitchenForm'

export const dynamic = 'force-dynamic'

export default async function WorkspaceKitchenPage() {
  if (!isWorkspaceConfigured()) return null

  const actor = await getWorkspaceActor()
  if (!actor) redirect('/sign-in?next=/workspace/kitchen')

  const store = await getMongoWorkspaceStore()
  const snapshot = await getWorkspaceSnapshot(store, actor)
  if (!snapshot || !snapshot.bakery.onboardingComplete) {
    redirect('/workspace/onboarding')
  }

  const role = snapshot.membership.role

  return (
    <main id="main-content">
      <h1>Kitchen inventory</h1>
      <a href="/recipe-lab">Open Recipe Lab →</a>
      <p>Record ingredients, recipes, local purchases, and waste for this bakery. Purchases are bookkeeping only. DoughForge does not charge a supplier or send an order.</p>
      <div className="card">
        <WorkspaceKitchenForm
          catalog={snapshot.catalog}
          ingredients={snapshot.ingredients}
          recipes={snapshot.recipes}
          events={snapshot.inventoryEvents}
          canWrite={roleAllows(role, 'write-inventory')}
          today={calendarDateInTimeZone(new Date(), snapshot.bakery.timezone)}
        />
      </div>
    </main>
  )
}
