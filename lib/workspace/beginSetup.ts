import { bakerySpecialties, specialtyStore } from '@/lib/bakery-specialties/service'
import { loadSettings, saveSettings } from '@/lib/business-settings/service'
import { settingsStore } from '@/lib/business-settings/store'
import { placesEnabled } from '@/lib/google-places/client'
import { placeLinks } from '@/lib/google-places/store'
import { isPlaceId } from '@/lib/google-places/types'
import { fields, normalizeField, own } from '@/public/business-settings/profile.js'
import { getMongoDb } from './mongo'
import { startSetup } from './setupStore'
import type { WorkspaceStore } from './store'
import type { WorkspaceActor } from './types'

// Keeps what someone imported while setting up, and opens the setup guide.
export async function beginSetup(store: WorkspaceStore, actor: WorkspaceActor, bakeryId: string, body: unknown) {
  const db = await getMongoDb()
  await startSetup(db, bakeryId)
  const { details, specialties, googlePlaceId } = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  if (placesEnabled() && isPlaceId(googlePlaceId)) await placeLinks(db).write(bakeryId, googlePlaceId)

  if (details && typeof details === 'object' && !Array.isArray(details)) {
    const kept: Record<string, string> = {}
    for (const [key, raw] of Object.entries(details)) {
      if (!own(fields, key) || key === 'name' || key === 'hours' || typeof raw !== 'string') continue
      try {
        const value = normalizeField(key, raw)
        if (value) kept[key] = value
      } catch { /* Leave out anything unusable. */ }
    }
    if (Object.keys(kept).length) {
      const settings = settingsStore(db)
      const current = await loadSettings(store, settings, actor)
      const values: Record<string, string> = { ...kept }
      for (const [key, raw] of Object.entries(current.profile.values)) {
        try { values[key] = normalizeField(key, raw) } catch { /* Skip a seed that doesn't fit. */ }
      }
      await saveSettings(store, settings, actor, { bakeryId, revision: current.revision, profile: { values, sources: {} } })
    }
  }

  if (Array.isArray(specialties) && specialties.length) {
    await bakerySpecialties(store, specialtyStore(db), actor, {
      body: { bakeryId, revision: 0, preferences: { categories: [], items: [], focusOnly: false, specialties } },
    })
  }
}
