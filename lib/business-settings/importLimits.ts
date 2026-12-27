import { createHash } from 'node:crypto'
import type { Db } from 'mongodb'
import { WorkspaceError } from '@/lib/workspace/errors'

const MINUTE = 60_000
const DAY = 1440 * MINUTE
export const IMPORT_LIMITS = { personPerTenMinutes: 6, personPerDay: 30, bakeryPerDay: 40 } as const

// A bakery's counter leaves with the bakery. A person's doesn't name a bakery, so
// deleting one and starting another doesn't reset it. Both expire within a day.
type Counter = { _id: string; bakeryId?: string; count: number; expiresAt: Date }

export interface ImportLimits {
  // Counts this attempt. False when there have been too many.
  take(userId: string, bakeryId: string): Promise<boolean>
}

export async function countImport(limits: ImportLimits, userId: string, bakeryId: string) {
  if (!await limits.take(userId, bakeryId)) {
    throw new WorkspaceError(429, 'import_limit', 'You’ve imported a lot in a short time. Wait a while, then try again.')
  }
}

export async function ensureImportLimitIndexes(db: Db) {
  const limits = db.collection('profileImportLimits')
  await Promise.all([limits.createIndex({ bakeryId: 1 }), limits.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })])
}

// Kept in the database, so every running copy of the site shares the same counts.
export function mongoImportLimits(db: Db): ImportLimits {
  const limits = db.collection<Counter>('profileImportLimits')

  async function count(name: string, duration: number, bakeryId?: string): Promise<number> {
    const end = (Math.floor(Date.now() / duration) + 1) * duration
    const increment = () => limits.findOneAndUpdate(
      { _id: `${name}:${duration}:${end}` },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(end), ...(bakeryId && { bakeryId }) } },
      { upsert: true, returnDocument: 'after' },
    )
    // Two first attempts can both try to insert the counter. The loser adds to it instead.
    const counter = await increment().catch(error => {
      if ((error as { code?: number })?.code !== 11000) throw error
      return increment()
    })
    return counter?.count ?? Infinity
  }

  return {
    async take(userId, bakeryId) {
      const person = `person:${createHash('sha256').update(userId).digest('hex')}`
      return await count(person, 10 * MINUTE) <= IMPORT_LIMITS.personPerTenMinutes
        && await count(person, DAY) <= IMPORT_LIMITS.personPerDay
        && await count(`bakery:${bakeryId}`, DAY, bakeryId) <= IMPORT_LIMITS.bakeryPerDay
    },
  }
}
