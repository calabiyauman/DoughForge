import type { Db, Document } from 'mongodb'
import type { BillingStore } from '@/lib/billing/store'
import { BILLING_COLLECTIONS } from '@/lib/billing/store'
import type {
  BillingAccount,
  CreditLedgerEntry,
  CreditPackCheckout,
  CreditReservation,
  CreditWalletRecord,
  StripeWebhookRecord,
} from '@/lib/billing/types'
import { getMongoDb } from '@/lib/workspace/mongo'
import { completeWrite, ignoreSuccessfulWriteConcern } from '@/lib/workspace/mongoWrite'

type StringIdDoc = Document & { _id: string }

function withoutId<T extends { id: string }>(doc: StringIdDoc): T {
  const { _id, ...rest } = doc
  return { ...(rest as unknown as T), id: (rest as { id?: string }).id || _id }
}

function omitEmpty(doc: StringIdDoc, keys: string[]): StringIdDoc {
  const next = { ...doc }
  for (const key of keys) {
    if (next[key] === '') delete next[key]
  }
  return next
}

export class MongoBillingStore implements BillingStore {
  constructor(private readonly db: Db) {}

  private collection(name: string) {
    const raw = this.db.collection<StringIdDoc>(name)
    return {
      find: raw.find.bind(raw),
      findOne: raw.findOne.bind(raw),
      createIndex: raw.createIndex.bind(raw),
      insertOne: (doc: StringIdDoc) => completeWrite(raw.insertOne(doc)),
      updateOne: (...args: Parameters<typeof raw.updateOne>) => completeWrite(raw.updateOne(...args)),
      deleteMany: (...args: Parameters<typeof raw.deleteMany>) => completeWrite(raw.deleteMany(...args)),
      findOneAndUpdate: (...args: Parameters<typeof raw.findOneAndUpdate>) =>
        ignoreSuccessfulWriteConcern(raw.findOneAndUpdate(...args), null),
    }
  }

  async getAccount(bakeryId: string) {
    const doc = await this.collection('billingAccounts').findOne({ bakeryId })
    return doc ? withoutId<BillingAccount>(doc) : null
  }

  async findAccountByCustomer(stripeCustomerId: string) {
    if (!stripeCustomerId) return null
    const doc = await this.collection('billingAccounts').findOne({ stripeCustomerId })
    return doc ? withoutId<BillingAccount>(doc) : null
  }

  async findAccountBySubscription(stripeSubscriptionId: string) {
    if (!stripeSubscriptionId) return null
    const doc = await this.collection('billingAccounts').findOne({ stripeSubscriptionId })
    return doc ? withoutId<BillingAccount>(doc) : null
  }

  async saveAccount(account: BillingAccount) {
    await this.collection('billingAccounts').updateOne(
      { _id: account.id },
      { $set: omitEmpty({ ...account, _id: account.id }, ['stripeCustomerId', 'stripeSubscriptionId']) },
      { upsert: true }
    )
    return account
  }

  async getWallet(bakeryId: string) {
    const doc = await this.collection('creditWallets').findOne({ bakeryId })
    return doc ? withoutId<CreditWalletRecord>(doc) : null
  }

  async insertWallet(wallet: CreditWalletRecord) {
    await this.collection('creditWallets').insertOne({ _id: wallet.id, ...wallet })
    return wallet
  }

  async compareAndSetWallet(bakeryId: string, expectedVersion: number, next: CreditWalletRecord) {
    const result = await ignoreSuccessfulWriteConcern(
      this.db.collection('creditWallets').updateOne(
        { bakeryId, version: expectedVersion },
        { $set: { ...next, _id: next.id } }
      ),
      { acknowledged: true, matchedCount: 1, modifiedCount: 1, upsertedCount: 0, upsertedId: null }
    )
    if (!result || result.matchedCount === 0) return null
    return this.getWallet(bakeryId)
  }

  async appendLedger(entry: CreditLedgerEntry) {
    await this.collection('creditLedger').insertOne({ _id: entry.id, ...entry })
    return entry
  }

  async findLedgerByAction(bakeryId: string, actionId: string, kind: CreditLedgerEntry['kind']) {
    const doc = await this.collection('creditLedger').findOne({ bakeryId, actionId, kind })
    return doc ? withoutId<CreditLedgerEntry>(doc) : null
  }

  async listLedger(bakeryId: string, limit = 20) {
    const docs = await this.collection('creditLedger').find({ bakeryId }).sort({ createdAt: -1 }).limit(limit).toArray()
    return docs.map(doc => withoutId<CreditLedgerEntry>(doc))
  }

  async getReservation(actionId: string) {
    const doc = await this.collection('creditReservations').findOne({ actionId })
    return doc ? withoutId<CreditReservation>(doc) : null
  }

  async insertReservation(reservation: CreditReservation) {
    await this.collection('creditReservations').insertOne({ _id: reservation.id, ...reservation })
    return reservation
  }

  async saveReservation(reservation: CreditReservation) {
    await this.collection('creditReservations').updateOne({ _id: reservation.id }, { $set: { ...reservation, _id: reservation.id } }, { upsert: true })
    return reservation
  }

  async listOpenReservations(bakeryId: string) {
    const docs = await this.collection('creditReservations').find({ bakeryId, status: 'reserved' }).toArray()
    return docs.map(doc => withoutId<CreditReservation>(doc))
  }

  async listExpiredReservations(nowIso: string) {
    const docs = await this.collection('creditReservations').find({ status: 'reserved', expiresAt: { $lte: nowIso } }).toArray()
    return docs.map(doc => withoutId<CreditReservation>(doc))
  }

  async getCheckout(id: string) {
    const doc = await this.collection('creditPackCheckouts').findOne({ id })
    return doc ? withoutId<CreditPackCheckout>(doc) : null
  }

  async findCheckoutByStripeId(stripeCheckoutId: string) {
    if (!stripeCheckoutId) return null
    const doc = await this.collection('creditPackCheckouts').findOne({ stripeCheckoutId })
    return doc ? withoutId<CreditPackCheckout>(doc) : null
  }

  async findCheckoutByPaymentIntent(stripePaymentIntentId: string) {
    if (!stripePaymentIntentId) return null
    const doc = await this.collection('creditPackCheckouts').findOne({ stripePaymentIntentId })
    return doc ? withoutId<CreditPackCheckout>(doc) : null
  }

  async insertCheckout(checkout: CreditPackCheckout) {
    await this.collection('creditPackCheckouts').insertOne(omitEmpty({ _id: checkout.id, ...checkout }, ['stripeCheckoutId', 'stripePaymentIntentId']))
    return checkout
  }

  async saveCheckout(checkout: CreditPackCheckout) {
    await this.collection('creditPackCheckouts').updateOne(
      { _id: checkout.id },
      { $set: omitEmpty({ ...checkout, _id: checkout.id }, ['stripeCheckoutId', 'stripePaymentIntentId']) },
      { upsert: true }
    )
    return checkout
  }

  async listOpenCheckouts(bakeryId: string) {
    const docs = await this.collection('creditPackCheckouts').find({ bakeryId, status: { $in: ['reserved', 'open'] } }).toArray()
    return docs.map(doc => withoutId<CreditPackCheckout>(doc))
  }

  async committedPackSpendCents(bakeryId: string, periodStart: string) {
    const docs = await this.collection('creditPackCheckouts').find({
      bakeryId,
      createdAt: { $gte: periodStart },
      status: { $in: ['reserved', 'open', 'paid'] },
    }).toArray()
    return docs.reduce((total, doc) => total + Number((doc as { chargeCents?: number }).chargeCents ?? 0), 0)
  }

  async getWebhook(id: string) {
    const doc = await this.collection('stripeWebhookInbox').findOne({ id })
    return doc ? withoutId<StripeWebhookRecord>(doc) : null
  }

  async insertWebhook(record: StripeWebhookRecord) {
    try {
      await this.collection('stripeWebhookInbox').insertOne({ _id: record.id, ...record })
      return record
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && (error as { code?: number }).code === 11000) return null
      throw error
    }
  }

  async saveWebhook(record: StripeWebhookRecord) {
    await this.collection('stripeWebhookInbox').updateOne({ _id: record.id }, { $set: { ...record, _id: record.id } }, { upsert: true })
    return record
  }

  async purgeBakery(bakeryId: string) {
    for (const name of BILLING_COLLECTIONS) {
      if (name === 'stripeWebhookInbox') {
        await ignoreSuccessfulWriteConcern(this.db.collection(name).deleteMany({ bakeryId }), undefined)
        continue
      }
      await ignoreSuccessfulWriteConcern(this.db.collection(name).deleteMany({ bakeryId }), undefined)
    }
  }

  async ensureIndexes() {
    await Promise.all([
      this.collection('billingAccounts').createIndex({ bakeryId: 1 }, { unique: true }),
      this.collection('billingAccounts').createIndex({ stripeCustomerId: 1 }, { unique: true, sparse: true }),
      this.collection('creditWallets').createIndex({ bakeryId: 1 }, { unique: true }),
      this.collection('creditLedger').createIndex({ bakeryId: 1, createdAt: -1 }),
      this.collection('creditLedger').createIndex({ bakeryId: 1, actionId: 1, kind: 1 }, { unique: true }),
      this.collection('creditReservations').createIndex({ actionId: 1 }, { unique: true }),
      this.collection('creditReservations').createIndex({ bakeryId: 1, status: 1 }),
      this.collection('creditPackCheckouts').createIndex({ bakeryId: 1, createdAt: -1 }),
      this.collection('creditPackCheckouts').createIndex({ stripeCheckoutId: 1 }, { unique: true, sparse: true }),
      this.collection('creditPackCheckouts').createIndex({ stripePaymentIntentId: 1 }, { unique: true, sparse: true }),
      this.collection('stripeWebhookInbox').createIndex({ createdAt: -1 }),
    ])
  }
}

let indexesReady: Promise<void> | null = null

export async function getMongoBillingStore(): Promise<MongoBillingStore> {
  const store = new MongoBillingStore(await getMongoDb())
  if (!indexesReady) {
    indexesReady = store.ensureIndexes().catch((error: unknown) => {
      indexesReady = null
      throw error
    })
  }
  await indexesReady
  return store
}
