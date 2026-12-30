import { redirect } from 'next/navigation'
import BakerySpecialties from '@/components/bakery-specialties/BakerySpecialties'
import { GoogleListing } from '@/components/google-places/GoogleListing'
import { placesEnabled } from '@/lib/google-places/client'
import { placeLinks } from '@/lib/google-places/store'
import { BusinessSettingsForm, type MetaStatus, type SquareStatus } from '@/components/workspace/BusinessSettingsForm'
import { META_IDS } from '@/lib/connections/meta'
import { StartSetup } from '@/components/workspace/setup/StartSetup'
import { setupWaiting } from '@/lib/workspace/setupStore'
import { loadSettings } from '@/lib/business-settings/service'
import { settingsStore } from '@/lib/business-settings/store'
import { bakeryConnections } from '@/lib/connections/server'
import { viewConnection } from '@/lib/connections/service'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { WorkspaceForbiddenError, WorkspaceNotFoundError } from '@/lib/workspace/errors'
import { getMongoDb } from '@/lib/workspace/mongo'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { getWorkspaceActor } from '@/lib/workspace/session'
import type { WorkspaceActor } from '@/lib/workspace/types'
import '@/public/business-settings/editor.css'

export const dynamic = 'force-dynamic'

// Only what the page shows. A problem with Square shouldn't close business settings.
async function squareStatus(actor: WorkspaceActor, bakeryId: string): Promise<SquareStatus> {
  try {
    const { state, canManage, environment } = await viewConnection(await getMongoWorkspaceStore(), await bakeryConnections(), actor, 'square', bakeryId)
    return { state, canManage, environment }
  } catch {
    console.error('The Square status could not be read for business settings.')
    return { state: 'unavailable', canManage: false, environment: null }
  }
}

// Only the ones set up here. The rest keep their “coming after approval” card.
async function metaStatuses(actor: WorkspaceActor, bakeryId: string): Promise<MetaStatus[]> {
  try {
    const connections = await bakeryConnections()
    if (!connections.vault) return []
    const store = await getMongoWorkspaceStore()
    return await Promise.all(META_IDS.filter(provider => connections.providers[provider]).map(async provider => {
      const { state, canManage, environment, reconnect, details } = await viewConnection(store, connections, actor, provider, bakeryId)
      return { provider, state, canManage, environment, saved: !!details, ...(reconnect && { reconnect }) }
    }))
  } catch {
    console.error('The Facebook and Instagram status could not be read for business settings.')
    return []
  }
}

export default async function BusinessSettingsPage() {
  if (!isWorkspaceConfigured()) return null
  const actor = await getWorkspaceActor()
  if (!actor) redirect('/sign-in?next=/workspace/settings')

  let initial
  try {
    initial = await loadSettings(await getMongoWorkspaceStore(), settingsStore(await getMongoDb()), actor)
  } catch (error) {
    if (error instanceof WorkspaceNotFoundError) redirect('/workspace/onboarding')
    if (error instanceof WorkspaceForbiddenError) {
      return <main id="main-content"><h1>Business details</h1><p>Only bakery owners and managers can view or edit these details.</p></main>
    }
    throw error
  }
  const places = placesEnabled()
  const linked = places && !!(await placeLinks(await getMongoDb()).read(initial.bakeryId).catch(() => null))
  const [location] = places ? await (await getMongoWorkspaceStore()).listLocations(initial.bakeryId).catch(() => []) : []
  const search = [initial.profile.values.name, location && `${location.city} ${location.region}`].filter(Boolean).join(', ')
  const meta = await metaStatuses(actor, initial.bakeryId)
  const from = meta.length ? 'your website or a connected account' : 'your website or Square'
  return (
    <main id="main-content">
      <h1>Business details</h1>
      <p>Your name, address, contact details and links in one place. Bring them in from {from}, or type them. Saving here doesn’t change your shop or site.</p>
      <p><a href="#bakery-specialties">Specialties and topics ↓</a></p>
      {await setupWaiting(await getMongoWorkspaceStore(), actor).catch(() => null) ? null : <StartSetup />}
      {places ? <GoogleListing bakeryId={initial.bakeryId} linked={linked} search={search} /> : null}
      <BusinessSettingsForm initial={initial} square={await squareStatus(actor, initial.bakeryId)} places={places} meta={meta} />
      <BakerySpecialties bakeryId={initial.bakeryId} />
    </main>
  )
}
