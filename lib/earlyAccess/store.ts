import type { Db } from 'mongodb'
import { requestKey } from '@/lib/admin/invites'
import { getMongoDb } from '@/lib/workspace/mongo'
import { isConsentVersion } from './consent'
import { DAY, HOUR, LIMITS_COLLECTION, retryDuplicate, turnCounter } from './limits'
import { RETENTION_MONTHS, type EarlyAccessRequest, type EarlyAccessStore } from './types'

// Site-wide records, not one bakery's, so they aren't in TENANT_COLLECTIONS.
type RequestDoc = Omit<EarlyAccessRequest, 'email' | 'unsubscribedAt'> & { _id: string }
// No email and no expiry. If it went when the request did, joining again or importing a list
// would put someone who said no back on the mailing list.
type OptOut = { _id: string; at: Date }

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
  await Promise.all(['earlyAccessRequests', LIMITS_COLLECTION].map((name) =>
    db.collection(name).createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })))
}

export function createEarlyAccessStore(db: Db, now = () => new Date()): EarlyAccessStore {
  const requests = db.collection<RequestDoc>('earlyAccessRequests')
  const optOuts = db.collection<OptOut>('marketingOptOuts')
  const count = turnCounter(db, now)
  const confirmed = { writeConcern: { w: 'majority' } } as const

  return {
    async takeTurn(visitor) {
      if (await count(`visitor:${visitor}`, HOUR) > VISITOR_HOURLY) return 'visitor-limit'
      return await count('site', DAY) > SITE_DAILY ? 'daily-limit' : 'ok'
    },
    async save({ email, name, bakeryName, agreedTo }) {
      const createdAt = now()
      const expiresAt = new Date(createdAt)
      expiresAt.setUTCMonth(expiresAt.getUTCMonth() + RETENTION_MONTHS)
      const consent = agreedTo && { version: agreedTo, at: createdAt }
      // MongoDB can take a minute or more to remove an expired record.
      await requests.deleteOne({ _id: email, expiresAt: { $lt: createdAt } })
      // Emails aren't verified, so a repeat request must not change the answers already saved.
      const saved = await retryDuplicate(() => requests.findOneAndUpdate(
        { _id: email },
        { $setOnInsert: { name, bakeryName, consent, createdAt, expiresAt } },
        { upsert: true, returnDocument: 'after', ...confirmed }
      ))
      if (saved?._id !== email) throw new Error('The early-access request was not stored.')
      // Someone who joined without agreeing can agree later. The first agreement is kept.
      if (consent && !isConsentVersion(saved.consent?.version)) {
        await requests.updateOne({ _id: email }, { $set: { consent } }, confirmed)
      }
    },
    async list() {
      const [rows, stopped] = await Promise.all([
        requests.find({ expiresAt: { $gt: now() } }).sort({ createdAt: -1 }).toArray(),
        optOuts.find({}).toArray(),
      ])
      const stoppedAt = new Map(stopped.map(({ _id, at }) => [_id, at]))
      return rows.map(({ _id, name, bakeryName, consent, createdAt, expiresAt }) => ({
        email: _id, name, bakeryName, createdAt, expiresAt,
        // Older records have a yes or no with no wording attached. That isn't agreement to this.
        consent: consent && isConsentVersion(consent.version) ? consent : null,
        unsubscribedAt: stoppedAt.get(requestKey(_id)) ?? null,
      }))
    },
    async remove(email) {
      return (await requests.deleteOne({ _id: email })).deletedCount === 1
    },
    async unsubscribe(key) {
      await retryDuplicate(() => optOuts.updateOne({ _id: key }, { $setOnInsert: { at: now() } }, { upsert: true, ...confirmed }))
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
