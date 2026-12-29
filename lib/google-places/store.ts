import { createHash } from 'node:crypto'
import type { Db } from 'mongodb'
import { WorkspaceNotFoundError } from '@/lib/workspace/errors'
import { completeWrite } from '@/lib/workspace/mongoWrite'
import { isPlaceId } from './types'

type Tenant = { _id: string; id: string; googlePlaceId?: string }

// Google lets DoughForge keep a place ID and nothing else from a listing.
export function placeLinks(db: Db) {
  const tenants = db.collection<Tenant>('bakeries')
  return {
    async read(bakeryId: string): Promise<string | null> {
      const doc = await tenants.findOne({ id: bakeryId }, { projection: { googlePlaceId: 1 } })
      if (!doc) throw new WorkspaceNotFoundError()
      return isPlaceId(doc.googlePlaceId) ? doc.googlePlaceId : null
    },
    async write(bakeryId: string, placeId: string | null): Promise<void> {
      if (placeId !== null && !isPlaceId(placeId)) throw new Error('Not a place ID.')
      await completeWrite(tenants.updateOne({ id: bakeryId }, placeId ? { $set: { googlePlaceId: placeId } } : { $unset: { googlePlaceId: '' } }))
    },
  }
}
export type PlaceLinks = ReturnType<typeof placeLinks>

const MINUTE = 60_000
const DAY = 1440 * MINUTE

export const PLACES_LIMITS = {
  suggest: { personPerTenMinutes: 60, personPerDay: 300, bakeryPerDay: 400, sitePerDay: 10_000 },
  lookup: { personPerTenMinutes: 20, personPerDay: 60, bakeryPerDay: 80, sitePerDay: 2_000 },
} as const
export type PlacesUse = keyof typeof PLACES_LIMITS

export interface PlacesLimits {
  take(use: PlacesUse, userId: string, bakeryId: string): Promise<boolean>
}

type Counter = { _id: string; bakeryId?: string; count: number; expiresAt: Date }

// Shares the import counters' collection, which already expires and leaves with the bakery.
export function mongoPlacesLimits(db: Db): PlacesLimits {
  const limits = db.collection<Counter>('profileImportLimits')
  async function count(name: string, duration: number, bakeryId?: string): Promise<number> {
    const end = (Math.floor(Date.now() / duration) + 1) * duration
    const increment = () => limits.findOneAndUpdate(
      { _id: `places:${name}:${duration}:${end}` },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(end), ...(bakeryId && { bakeryId }) } },
      { upsert: true, returnDocument: 'after' },
    )
    const counter = await increment().catch(error => {
      if ((error as { code?: number })?.code !== 11000) throw error
      return increment()
    })
    return counter?.count ?? Infinity
  }
  return {
    async take(use, userId, bakeryId) {
      const limit = PLACES_LIMITS[use]
      const person = `${use}:person:${createHash('sha256').update(userId).digest('hex')}`
      return await count(person, 10 * MINUTE) <= limit.personPerTenMinutes
        && await count(person, DAY) <= limit.personPerDay
        && await count(`${use}:bakery:${bakeryId}`, DAY, bakeryId) <= limit.bakeryPerDay
        && await count(`${use}:site`, DAY) <= limit.sitePerDay
    },
  }
}
