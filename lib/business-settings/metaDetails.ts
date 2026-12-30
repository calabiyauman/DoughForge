import type { MetaId } from '@/lib/connections/meta'
import { liveConnection, withAccess, type Connections } from '@/lib/connections/service'
import type { ConnectionRecord, SavedDetails } from '@/lib/connections/types'
import type { WorkspaceStore } from '@/lib/workspace/store'
import type { WorkspaceActor } from '@/lib/workspace/types'
import { validateProfile } from '@/public/business-settings/profile.js'
import type { ImportChoice } from './listing'
import { facebookListing, instagramListing } from './providerListings'
import { loadSettings } from './service'
import type { BusinessProfile, SettingsStore } from './store'

// Reads the connected account and keeps a cleaned copy with the connection.
export async function saveMetaDetails(connections: Connections, record: ConnectionRecord, userId: string): Promise<ImportChoice[]> {
  const provider = record.provider as MetaId
  const profiles = await withAccess(connections, record, userId, async token => connections.providers[provider]?.profiles(token, record.page?.id) ?? [])
  const choices = profiles.map(provider === 'facebook' ? facebookListing : instagramListing)
  if (choices.length) {
    const details: SavedDetails = { at: new Date(), profiles: choices.map(({ name, found }) => ({ name, found })) }
    await connections.store.update(record, { details })
  }
  return choices
}

export function savedChoices(details: SavedDetails): ImportChoice[] {
  return details.profiles.map(({ name, found }) => ({
    name, found, notes: ['These are the details we saved earlier. Reconnect to get the latest.'],
  }))
}

// Fills empty fields only. An address waits for the owner, in case it’s a home, and so does anything unclear.
export function fillEmpty(profile: BusinessProfile, choice: ImportChoice): { profile: BusinessProfile; filled: number } {
  const values = { ...profile.values }
  const sources = { ...profile.sources }
  let filled = 0
  for (const { key, value, source, unsure } of choice.found) {
    if (values[key] || unsure || key === 'address') continue
    values[key] = value
    sources[key] = source
    filled += 1
  }
  return { profile: filled ? validateProfile({ values, sources }) : profile, filled }
}

export type SavedOnConnect = { saved: boolean; filled: number; pages: number }

// Runs once the owner confirms. A failure here leaves the connection in place.
export async function storeOnConnect(
  store: WorkspaceStore, settings: SettingsStore, connections: Connections, actor: WorkspaceActor, bakeryId: string, provider: MetaId,
): Promise<SavedOnConnect> {
  let choices: ImportChoice[]
  try {
    choices = await saveMetaDetails(connections, await liveConnection(connections, bakeryId, provider), actor.userId)
  } catch (error) {
    console.error('Connected details were not saved:', error instanceof Error ? error.name : 'unknown')
    return { saved: false, filled: 0, pages: 0 }
  }
  if (!choices.length) return { saved: false, filled: 0, pages: 0 }
  // With several Pages, the owner picks one in Business details.
  if (choices.length > 1) return { saved: true, filled: 0, pages: choices.length }
  try {
    const current = await loadSettings(store, settings, actor)
    if (current.bakeryId !== bakeryId) return { saved: true, filled: 0, pages: 1 }
    const { profile, filled } = fillEmpty(current.profile, choices[0])
    if (filled) await settings.write(bakeryId, current.revision, profile)
    return { saved: true, filled, pages: 1 }
  } catch (error) {
    console.error('Business details were not filled in:', error instanceof Error ? error.name : 'unknown')
    return { saved: true, filled: 0, pages: 1 }
  }
}
