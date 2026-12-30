import type { Db } from 'mongodb'
import type { AuthorizationState, ConnectionAudit, ConnectionRecord, ProviderId } from './types'

// Says which bakery an outside account belongs to. The unique _id stops two bakeries sharing one.
type AccountClaim = { _id: string; bakeryId: string }
type AccountKey = Pick<ConnectionRecord, 'provider' | 'environment' | 'accountId'>

export type ConnectionStore = ReturnType<typeof connectionStore>

export function connectionKey(bakeryId: string, provider: ProviderId, slot: 'live' | 'pending'): string {
  return `${bakeryId}:${provider}:${slot}`
}

function accountKey({ provider, environment, accountId }: AccountKey): string {
  return `${provider}:${environment}:${accountId}`
}

export async function ensureConnectionIndexes(db: Db) {
  await Promise.all([
    ...['bakeryConnections', 'connectionStates', 'connectionAccounts', 'connectionAudit'].map(name => db.collection(name).createIndex({ bakeryId: 1 })),
    db.collection('bakeryConnections').createIndex({ status: 1, refreshedAt: 1 }),
    db.collection('bakeryConnections').createIndex({ provider: 1, accountId: 1 }),
    db.collection('bakeryConnections').createIndex({ 'page.id': 1 }),
    db.collection('bakeryConnections').createIndex({ 'page.instagramId': 1 }),
    db.collection('bakeryConnections').createIndex({ purgeAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('connectionStates').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('connectionAudit').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
  ])
}

export function connectionStore(db: Db) {
  const records = db.collection<ConnectionRecord>('bakeryConnections')
  const states = db.collection<AuthorizationState>('connectionStates')
  const accounts = db.collection<AccountClaim>('connectionAccounts')
  const audit = db.collection<ConnectionAudit>('connectionAudit')

  return {
    async saveState(state: AuthorizationState) {
      await states.insertOne(state)
    },
    // Deleting decides who wins, so the same value never works twice.
    async takeState(_id: string): Promise<AuthorizationState | null> {
      const state = await states.findOne({ _id })
      return state && (await states.deleteOne({ _id })).deletedCount === 1 ? state : null
    },

    get: (bakeryId: string, provider: ProviderId, slot: 'live' | 'pending') => records.findOne({ _id: connectionKey(bakeryId, provider, slot), bakeryId }),
    list: (bakeryId: string) => records.find({ bakeryId }).sort({ _id: 1 }).toArray(),
    forAccount: (provider: ProviderId, accountId: string) => records.find({ provider, accountId }).toArray(),
    forPage: (id: string) => records.findOne({ provider: 'facebook', status: 'active', 'page.id': id }),
    forInstagram: (id: string) => records.findOne({ provider: 'facebook', status: 'active', 'page.instagramId': id }),
    // Includes refused connections until their access runs out, so one bad day on either side can recover.
    due: (refreshedBefore: Date, now: Date) => records.find({
      status: { $in: ['active', 'needs-reconnecting'] }, refreshedAt: { $lt: refreshedBefore }, expiresAt: { $gt: now },
    }).sort({ refreshedAt: 1 }).toArray(),
    abandoned: (createdBefore: Date) => records.find({ status: 'pending', createdAt: { $lt: createdBefore } }).toArray(),
    async put(record: ConnectionRecord) {
      await records.replaceOne({ _id: record._id, bakeryId: record.bakeryId }, record, { upsert: true })
    },
    // Matches only the same authorization, and only the lock holder when a lock is given.
    async update({ _id, connectionId }: ConnectionRecord, change: Partial<ConnectionRecord>, lockId?: string): Promise<boolean> {
      const filter = { _id, connectionId, ...(lockId && { lockId }) }
      return (await records.updateOne(filter, { $set: { ...change, updatedAt: new Date() } })).matchedCount === 1
    },
    async remove({ _id, connectionId }: ConnectionRecord): Promise<boolean> {
      return (await records.deleteOne({ _id, connectionId })).deletedCount === 1
    },
    // Fails if someone else holds the lock or has renewed the tokens since this record was read.
    async lock({ _id, connectionId, refreshedAt }: ConnectionRecord, lockId: string, now: Date, until: Date): Promise<boolean> {
      const filter = { _id, connectionId, refreshedAt, lockedUntil: { $lt: now } }
      return (await records.updateOne(filter, { $set: { lockId, lockedUntil: until } })).matchedCount === 1
    },

    async accountOwner(account: AccountKey): Promise<string | null> {
      return (await accounts.findOne({ _id: accountKey(account) }))?.bakeryId ?? null
    },
    // False when the account belongs to another bakery.
    async claimAccount(account: AccountKey, bakeryId: string): Promise<boolean> {
      try {
        await accounts.insertOne({ _id: accountKey(account), bakeryId })
        return true
      } catch (error) {
        if ((error as { code?: number })?.code !== 11000) throw error
        return (await accounts.findOne({ _id: accountKey(account) }))?.bakeryId === bakeryId
      }
    },
    async releaseAccount(account: AccountKey, bakeryId: string) {
      await accounts.deleteOne({ _id: accountKey(account), bakeryId })
    },

    async openAudit(entry: ConnectionAudit) {
      await audit.insertOne(entry)
    },
    async forgetAccount(provider: ProviderId, accountId: string) {
      await audit.updateMany({ provider, accountId }, { $set: { accountId: '' } })
    },
    async closeAudit({ _id, bakeryId }: ConnectionAudit, outcome: ConnectionAudit['outcome'], detail: ConnectionAudit['detail']) {
      await audit.updateOne({ _id, bakeryId }, { $set: { outcome, detail, updatedAt: new Date() } })
    },
  }
}
