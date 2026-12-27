import type { Db } from 'mongodb'
import { emailDay, type OrderEmailLog } from './log'
import type { OrderEmailRecord } from './types'

type Counter = { _id: string; bakeryId: string; count: number; expiresAt: Date }

function isDuplicate(error: unknown): boolean {
  return (error as { code?: number })?.code === 11000
}

// Email records have no expiry: they are what stops the same email going out
// twice. They leave with the bakery. Only the daily counters expire.
export async function ensureEmailIndexes(db: Db) {
  await Promise.all([
    db.collection('orderEmails').createIndex({ bakeryId: 1 }),
    db.collection('orderEmailLimits').createIndex({ bakeryId: 1 }),
    db.collection('orderEmailLimits').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
  ])
}

export function mongoEmailLog(db: Db): OrderEmailLog {
  const emails = db.collection<OrderEmailRecord>('orderEmails')
  const limits = db.collection<Counter>('orderEmailLimits')
  return {
    list: bakeryId => emails.find({ bakeryId }).toArray(),
    find: (bakeryId, _id) => emails.findOne({ _id, bakeryId }),
    async claim(record, previous) {
      if (previous) {
        const { _id, bakeryId, ...changes } = record
        return (await emails.updateOne({ _id, bakeryId, attempt: previous.attempt }, { $set: changes })).matchedCount === 1
      }
      try {
        await emails.insertOne(record)
        return true
      } catch (error) {
        if (isDuplicate(error)) return false
        throw error
      }
    },
    async update({ _id, bakeryId, attempt }, change) {
      return (await emails.updateOne({ _id, bakeryId, attempt }, { $set: { ...change, updatedAt: new Date() } })).matchedCount === 1
    },
    async takeSend(bakeryId, limit) {
      const { _id, expiresAt } = emailDay(bakeryId)
      const increment = () => limits.findOneAndUpdate(
        { _id, bakeryId }, { $inc: { count: 1 }, $setOnInsert: { expiresAt } }, { upsert: true, returnDocument: 'after' }
      )
      // Two first emails of the day can both try to insert the counter; the loser increments it instead.
      const counter = await increment().catch(error => {
        if (!isDuplicate(error)) throw error
        return increment()
      })
      return (counter?.count ?? Infinity) <= limit
    },
  }
}
