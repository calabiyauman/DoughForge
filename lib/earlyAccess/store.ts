import type { Db } from 'mongodb'
import { getMongoDb } from '@/lib/workspace/mongo'
import { RETENTION_MONTHS, type EarlyAccessInput, type EarlyAccessRequest, type EarlyAccessStore } from './types'

// Site-wide records, not one bakery's, so they aren't in TENANT_COLLECTIONS.
type RequestDoc = Omit<EarlyAccessRequest, 'email'> & { _id: string }
type Counter = { _id: string; count: number; expiresAt: Date }

const HOUR = 3_600_000
const DAY = 24 * HOUR
const VISITOR_HOURLY = 5
const SITE_DAILY = 500

let ready: Promise<unknown> | undefined

// Without the expiry indexes nothing would be deleted on time, so nothing is saved either.
export async function earlyAccessStore(): Promise<EarlyAccessStore> {
  const db = await getMongoDb()
  ready ??= ensureEarlyAccessIndexes(db).catch((error) => {
    ready = undefined
    throw error
  })
  await ready
  return createEarlyAccessStore(db)
}

export async function ensureEarlyAccessIndexes(db: Db) {
  await Promise.all(['earlyAccessRequests', 'earlyAccessLimits'].map((name) =>
    db.collection(name).createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })))
}

// Two first writes for one key can both try to insert it. The loser finds it on the second try.
async function retryDuplicate<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write()
  } catch (error) {
    if ((error as { code?: number })?.code !== 11000) throw error
    return write()
  }
}

export function createEarlyAccessStore(db: Db, now = () => new Date()): EarlyAccessStore {
  const requests = db.collection<RequestDoc>('earlyAccessRequests')
  const limits = db.collection<Counter>('earlyAccessLimits')

  // Counted in the database, so every server instance shares one limit.
  async function count(name: string, duration: number): Promise<number> {
    const end = (Math.floor(now().getTime() / duration) + 1) * duration
    const counter = await retryDuplicate(() => limits.findOneAndUpdate(
      { _id: `${name}:${end}` },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(end) } },
      { upsert: true, returnDocument: 'after' }
    ))
    return counter?.count ?? Infinity
  }

  return {
    async takeTurn(visitor) {
      if (await count(`visitor:${visitor}`, HOUR) > VISITOR_HOURLY) return 'visitor-limit'
      return await count('site', DAY) > SITE_DAILY ? 'daily-limit' : 'ok'
    },
    async save({ email, ...answers }: EarlyAccessInput) {
      const createdAt = now()
      const expiresAt = new Date(createdAt)
      expiresAt.setUTCMonth(expiresAt.getUTCMonth() + RETENTION_MONTHS)
      // MongoDB can take a minute or more to remove an expired record.
      await requests.deleteOne({ _id: email, expiresAt: { $lt: createdAt } })
      // Emails aren't verified, so a repeat request must not change what's already saved.
      const saved = await retryDuplicate(() => requests.findOneAndUpdate(
        { _id: email },
        { $setOnInsert: { ...answers, createdAt, expiresAt } },
        { upsert: true, returnDocument: 'after', writeConcern: { w: 'majority' } }
      ))
      if (saved?._id !== email) throw new Error('The early-access request was not stored.')
    },
    async list() {
      const rows = await requests.find({ expiresAt: { $gt: now() } }).sort({ createdAt: -1 }).toArray()
      return rows.map(({ _id, ...row }) => ({ ...row, email: _id }))
    },
    async remove(email) {
      return (await requests.deleteOne({ _id: email })).deletedCount === 1
    },
    async counts() {
      const events = db.collection('analyticsEvents')
      const views = (path: string) => events.countDocuments({ bakeryId: null, name: 'page_view', path })
      const [landingViews, demoViews, completed] = await Promise.all([
        views('/'), views('/demo'), events.countDocuments({ bakeryId: null, name: 'early_access_requested' }),
      ])
      return { landingViews, demoViews, requests: completed }
    },
  }
}
