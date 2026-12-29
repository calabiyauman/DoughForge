import type { Db } from 'mongodb'
import { WorkspaceError, WorkspaceNotFoundError } from '@/lib/workspace/errors'
import { ignoreSuccessfulWriteConcern } from '@/lib/workspace/mongoWrite'
import { validateProfile } from '@/public/business-settings/profile.js'

export type BusinessProfile = ReturnType<typeof validateProfile>
export type BusinessSettings = { revision: number; profile: BusinessProfile }
type SettingsDocument = { _id: string; id: string; businessSettings?: BusinessSettings }

// A dedicated namespace on the tenant document makes deletion atomic and prevents orphan
// writes after deletion. Other workspace reads omit this namespace in fromBakery().
export function settingsStore(db: Db) {
  const tenants = db.collection<SettingsDocument>('bakeries')
  return {
    async read(bakeryId: string): Promise<BusinessSettings | null> {
      const record = await tenants.findOne({ id: bakeryId }, { projection: { businessSettings: 1 } })
      if (!record) throw new WorkspaceNotFoundError()
      const saved = record.businessSettings
      return saved ? { revision: saved.revision, profile: validateProfile(saved.profile) } : null
    },
    async write(bakeryId: string, revision: number, profile: BusinessProfile): Promise<BusinessSettings> {
      const businessSettings = { revision: revision + 1, profile }
      const result = await ignoreSuccessfulWriteConcern(tenants.updateOne(
        { id: bakeryId, 'businessSettings.revision': revision === 0 ? { $exists: false } : revision },
        { $set: { businessSettings } }
      ), null)
      const matched = result ? result.matchedCount === 1
        : (await tenants.findOne({ id: bakeryId }, { projection: { businessSettings: 1 } }))?.businessSettings?.revision === businessSettings.revision
      if (!matched) {
        throw new WorkspaceError(409, 'settings_changed', 'Settings changed elsewhere. Reload before saving again.')
      }
      return businessSettings
    },
  }
}

export type SettingsStore = ReturnType<typeof settingsStore>
