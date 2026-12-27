import { redirect } from 'next/navigation'
import { OtherConnections } from '@/components/workspace/OtherConnections'
import { SquareConnection } from '@/components/workspace/SquareConnection'
import { bakeryConnections } from '@/lib/connections/server'
import { viewConnection } from '@/lib/connections/service'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { calendarDateInTimeZone } from '@/lib/workspace/service'

export const dynamic = 'force-dynamic'

export default async function ConnectionsPage({ searchParams }: { searchParams: { square?: string | string[] } }) {
  if (!isWorkspaceConfigured()) return null
  const actor = await getWorkspaceActor()
  if (!actor) redirect('/sign-in?next=/workspace/connections')

  const store = await getMongoWorkspaceStore()
  const [membership] = await store.findMembershipsByUser(actor.userId)
  const bakery = membership && await store.getBakery(membership.bakeryId)
  if (!bakery?.onboardingComplete) redirect('/workspace/onboarding')

  const view = await viewConnection(store, await bakeryConnections(), actor, 'square', bakery.id)
  const locations = view.canSync ? (await store.listLocations(bakery.id)).map(({ id, name }) => ({ id, name })) : []

  return (
    <main id="main-content">
      <h1>Connections</h1>
      <p>Bring in information from the other tools your bakery uses. The owner connects accounts. Owners and managers can sync.</p>
      <SquareConnection
        view={view}
        locations={locations}
        today={calendarDateInTimeZone(new Date(), bakery.timezone)}
        result={typeof searchParams.square === 'string' ? searchParams.square : ''}
      />
      <OtherConnections links={{
        settings: '/workspace/settings', campaigns: '/workspace/campaigns',
        ...(view.canSync && { sales: '/workspace/sales/import' }),
      }} />
    </main>
  )
}
