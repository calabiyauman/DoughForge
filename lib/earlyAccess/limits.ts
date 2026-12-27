import type { Db } from 'mongodb'

type Counter = { _id: string; count: number; expiresAt: Date }

export const HOUR = 3_600_000
export const DAY = 24 * HOUR
export const LIMITS_COLLECTION = 'earlyAccessLimits'

export function isDuplicate(error: unknown): boolean {
  return (error as { code?: number })?.code === 11000
}

// Two first writes for one key can both try to insert it. The loser finds it on the second try.
export async function retryDuplicate<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write()
  } catch (error) {
    if (!isDuplicate(error)) throw error
    return write()
  }
}

// Counted in the database, so every server instance shares one limit. Resolves to how many
// there have been in the current hour or day, including this one.
export function turnCounter(db: Db, now = () => new Date()) {
  const limits = db.collection<Counter>(LIMITS_COLLECTION)
  return async (name: string, duration: number): Promise<number> => {
    const end = (Math.floor(now().getTime() / duration) + 1) * duration
    const counter = await retryDuplicate(() => limits.findOneAndUpdate(
      { _id: `${name}:${end}` },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(end) } },
      { upsert: true, returnDocument: 'after' }
    ))
    return counter?.count ?? Infinity
  }
}
