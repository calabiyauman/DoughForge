import { randomUUID } from 'node:crypto'
import type { Db } from 'mongodb'
import { requestKey } from '@/lib/admin/invites'
import { INVITATION_DAYS } from '@/lib/demoBooking/tokens'
import { countEmail } from '@/lib/siteEmail'
import { getMongoDb } from '@/lib/workspace/mongo'
import { isConsentVersion } from './consent'
import { DAY, HOUR, LIMITS_COLLECTION, retryDuplicate, turnCounter } from './limits'
import { RETENTION_MONTHS, type EarlyAccessRequest, type EarlyAccessStore, type Welcome } from './types'
import { cleanUtm } from './utm'

// Site-wide records, not one bakery's, so they aren't in TENANT_COLLECTIONS.
// Older records have no welcome. Person is the scrambled form of the email, added with the welcome.
type RequestDoc = Omit<EarlyAccessRequest, 'email' | 'unsubscribedAt' | 'welcome'> & { _id: string; welcome?: Welcome | null; person?: string }
// No email and no expiry. If it went when the request did, joining again or importing a list
// would put someone who said no back on the mailing list.
type OptOut = { _id: string; at: Date }

const VISITOR_HOURLY = 5
const SITE_DAILY = 500

// Confirmation emails go to addresses nobody has checked, so they're limited more tightly.
const WELCOMES_PER_VISITOR_DAILY = 10
const WELCOMES_PER_ADDRESS_DAILY = 3
// Resend's free plan allows 100 emails a day. Confirmations stop once this many of any kind have
// gone out, which leaves the rest for password resets and demos.
const WELCOMES_STOP_AT = 50
// By then the demo link in the first one has expired.
const WELCOME_AGAIN_DAYS = INVITATION_DAYS
// It may have arrived, so wait before trying again.
const UNKNOWN_AGAIN_DAYS = 1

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
  await Promise.all([
    ...['earlyAccessRequests', LIMITS_COLLECTION].map((name) => db.collection(name).createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })),
    db.collection('earlyAccessRequests').createIndex({ person: 1 }),
  ])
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
    async save({ email, name, bakeryName, agreedTo, utm }) {
      const createdAt = now()
      const expiresAt = new Date(createdAt)
      expiresAt.setUTCMonth(expiresAt.getUTCMonth() + RETENTION_MONTHS)
      const consent = agreedTo && { version: agreedTo, at: createdAt }
      // MongoDB can take a minute or more to remove an expired record.
      await requests.deleteOne({ _id: email, expiresAt: { $lt: createdAt } })
      // Emails aren't verified, so a repeat request must not change the answers or campaign tags already saved.
      const saved = await retryDuplicate(() => requests.findOneAndUpdate(
        { _id: email },
        { $setOnInsert: { name, bakeryName, consent, ...(utm && { utm }), createdAt, expiresAt } },
        { upsert: true, returnDocument: 'after', ...confirmed }
      ))
      if (saved?._id !== email) throw new Error('The early-access request was not stored.')
      // Someone who joined without agreeing can agree later. The first agreement is kept.
      if (consent && !isConsentVersion(saved.consent?.version)) {
        await requests.updateOne({ _id: email }, { $set: { consent } }, confirmed)
      }
    },
    async find(person) {
      const found = await requests.findOne({ person, expiresAt: { $gt: now() } })
      return found && { email: found._id, name: found.name, bakeryName: found.bakeryName }
    },
    async startWelcome(email, from) {
      const at = now()
      const before = (days: number) => ({ $lt: new Date(at.getTime() - days * DAY) })
      const due = from ? {
        _id: email,
        $or: [
          { welcome: null }, { 'welcome.state': 'failed' },
          { 'welcome.state': 'unknown', 'welcome.at': before(UNKNOWN_AGAIN_DAYS) },
          { 'welcome.state': 'sent', 'welcome.at': before(WELCOME_AGAIN_DAYS) },
        ],
      } : { _id: email }
      // Checked before counting, so repeats don't use up the day's emails.
      if (!await requests.findOne(due)) return null
      if (from && (
        await count(`welcome-visitor:${from.visitor}`, DAY) > WELCOMES_PER_VISITOR_DAILY
        || await count(`welcome-address:${from.address}`, DAY) > WELCOMES_PER_ADDRESS_DAILY
      )) return null
      if (await countEmail(db, now) > WELCOMES_STOP_AT && from) return null
      // Saved before sending. If the server stops halfway, it stays "unknown".
      const welcome: Welcome = { id: randomUUID(), state: 'unknown', at }
      return await requests.findOneAndUpdate(due, { $set: { welcome, person: requestKey(email) } }, confirmed) ? welcome : null
    },
    async finishWelcome(email, welcome) {
      await requests.updateOne({ _id: email, 'welcome.id': welcome.id }, { $set: { welcome } }, confirmed)
    },
    async list() {
      const [rows, stopped] = await Promise.all([
        requests.find({ expiresAt: { $gt: now() } }).sort({ createdAt: -1 }).toArray(),
        optOuts.find({}).toArray(),
      ])
      const stoppedAt = new Map(stopped.map(({ _id, at }) => [_id, at]))
      return rows.map(({ _id, name, bakeryName, consent, utm, welcome, createdAt, expiresAt }) => {
        const tags = cleanUtm(utm)
        return {
          email: _id, name, bakeryName, createdAt, expiresAt, welcome: welcome ?? null,
          ...(tags && { utm: tags }),
          // Older records have a yes or no with no wording attached. That isn't agreement to this.
          consent: consent && isConsentVersion(consent.version) ? consent : null,
          unsubscribedAt: stoppedAt.get(requestKey(_id)) ?? null,
        }
      })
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
