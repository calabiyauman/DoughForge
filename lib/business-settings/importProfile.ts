import { liveConnection, requireConnectionRole, withAccess, type Connections } from '@/lib/connections/service'
import { WorkspaceForbiddenError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { assertKillSwitchOpen } from '@/lib/workspace/killSwitch'
import type { WorkspaceStore } from '@/lib/workspace/store'
import type { WorkspaceActor } from '@/lib/workspace/types'
import { countImport, type ImportLimits } from './importLimits'
import type { ImportChoice } from './listing'
import { squareListing } from './providerListings'
import type { Network } from './publicFetch'
import { resolveBakery } from './service'
import { importWebsite, parseWebsiteAddress } from './website'

export interface ImportServices {
  store: WorkspaceStore
  limits: ImportLimits
  network: Network
  connections: () => Promise<Connections>
}

const SOURCES = ['website', 'square'] as const
type Source = (typeof SOURCES)[number]

async function importSquare({ store, connections }: ImportServices, actor: WorkspaceActor, bakeryId: string): Promise<ImportChoice[]> {
  await requireConnectionRole(store, actor, bakeryId, 'sync-connections')
  const square = await connections()
  const record = await liveConnection(square, bakeryId, 'square')
  return withAccess(square, record, actor.userId, async token => {
    const service = square.providers.square
    if (!service) return []
    const locations = await service.listings(token)
    // Square puts the public business name on each location. The account's name covers any without one.
    const fallback = locations.some(location => !location.businessName) ? (await service.account(token)).name : ''
    return locations.map(location => squareListing({ ...location, businessName: location.businessName || fallback }))
  })
}

// Finds details to review. It never writes to the bakery: saving is a separate request, with its own revision check.
export async function importProfile(services: ImportServices, actor: WorkspaceActor | null, input: unknown): Promise<{ choices: ImportChoice[] }> {
  const bakery = await resolveBakery(services.store, actor)
  const { bakeryId, source: name, address, ownSite } = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  if (!actor || bakeryId !== bakery.id) throw new WorkspaceForbiddenError()
  const source = SOURCES.find((entry): entry is Source => entry === name)
  if (!source) throw new WorkspaceValidationError(['Choose where to import from.'])
  if (source === 'website') {
    assertKillSwitchOpen('website-import')
    if (ownSite !== true) throw new WorkspaceValidationError(['Confirm this is your own bakery’s website.'])
    // A typing mistake shouldn't use up a try.
    parseWebsiteAddress(address)
  }
  await countImport(services.limits, actor.userId, bakery.id)
  switch (source) {
    case 'website': return { choices: [await importWebsite(services.network, address)] }
    case 'square': return { choices: await importSquare(services, actor, bakery.id) }
    default: {
      const exhaustive: never = source
      return exhaustive
    }
  }
}
