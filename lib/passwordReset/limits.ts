import { createHmac } from 'node:crypto'
import type { Db } from 'mongodb'

type Counter = { _id: string; count: number; expiresAt: Date }

const HOUR = 3_600_000

// The most of each kind in one clock hour.
export const RESET_LIMITS = {
  // Reset requests from one connection.
  connection: 10,
  // Reset requests for one email address, whether or not it has an account.
  address: 3,
  // New passwords sent from one connection.
  attempt: 20,
} as const
export type ResetLimit = keyof typeof RESET_LIMITS

// Counted in the database, so every server instance shares one limit.
export function resetLimits(db: Db, secret: string) {
  const limits = db.collection<Counter>('passwordResetLimits')
  let ready: Promise<unknown> | undefined

  return {
    // Email and IP addresses are stored only as keyed hashes.
    async take(kind: ResetLimit, value: string): Promise<boolean> {
      ready ??= limits.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }).catch(error => {
        ready = undefined
        throw error
      })
      await ready
      const end = (Math.floor(Date.now() / HOUR) + 1) * HOUR
      const _id = `${kind}:${createHmac('sha256', secret).update(`password-reset:${kind}:${value}`).digest('hex')}:${end}`
      const count = () => limits.findOneAndUpdate(
        { _id }, { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(end) } }, { upsert: true, returnDocument: 'after' }
      )
      // Two first requests can both try to add the counter. The loser adds to it instead.
      const counter = await count().catch(error => {
        if ((error as { code?: number })?.code !== 11000) throw error
        return count()
      })
      return (counter?.count ?? Infinity) <= RESET_LIMITS[kind]
    },
  }
}
