import { redirect } from 'next/navigation'
import { MetaConnection } from '@/components/workspace/MetaConnection'
import { OtherConnections } from '@/components/workspace/OtherConnections'
import { SquareConnection } from '@/components/workspace/SquareConnection'
import { META_IDS } from '@/lib/connections/meta'
import { bakeryConnections } from '@/lib/connections/server'
import { viewConnection } from '@/lib/connections/service'
import { providerName } from '@/lib/connections/types'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { calendarDateInTimeZone } from '@/lib/workspace/service'

export const dynamic = 'force-dynamic'

type Result = string | string[] | undefined
const resultOf = (value: Result) => typeof value === 'string' ? value : ''

export default async function ConnectionsPage({ searchParams }: { searchParams: { square?: Result; facebook?: Result; instagram?: Result } }) {
  if (!isWorkspaceConfigured()) return null
  const actor = await getWorkspaceActor()
  if (!actor) redirect('/sign-in?next=/workspace/connections')

  const store = await getMongoWorkspaceStore()
  const [membership] = await store.findMembershipsByUser(actor.userId)
  const bakery = membership && await store.getBakery(membership.bakeryId)
  if (!bakery?.onboardingComplete) redirect('/workspace/onboarding')

  const connections = await bakeryConnections()
  const view = await viewConnection(store, connections, actor, 'square', bakery.id)
  const locations = view.canSync ? (await store.listLocations(bakery.id)).map(({ id, name }) => ({ id, name })) : []
  const meta = (await Promise.all(META_IDS.map(async provider => ({ provider, view: await viewConnection(store, connections, actor, provider, bakery.id) }))))
    // Until it's set up, the manual card stays. An owner with a leftover connection can still remove it.
    .filter(({ provider, view: shown }) => shown.hasRecord || (connections.providers[provider] && connections.vault))

  return (
    <main id="main-content">
      <h1>Connected Accounts</h1>
      <p>Bring in information from the other tools your bakery uses. The owner connects accounts. Owners and managers can sync.</p>
      {meta.map(({ provider, view: shown }) => (
        <MetaConnection key={provider} provider={provider} view={shown} result={resultOf(searchParams[provider])} timeZone={bakery.timezone} />
      ))}
      <SquareConnection
        view={view}
        locations={locations}
        today={calendarDateInTimeZone(new Date(), bakery.timezone)}
        result={resultOf(searchParams.square)}
      />
      <OtherConnections hidden={meta.map(({ provider }) => providerName(provider))} links={{
        settings: '/workspace/settings', campaigns: '/workspace/campaigns',
        ...(view.canSync && { sales: '/workspace/sales/import' }),
      }} />
    </main>
  )
}
