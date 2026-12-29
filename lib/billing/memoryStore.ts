import type { BillingStore } from '@/lib/billing/store'
import type {
  BillingAccount,
  CreditLedgerEntry,
  CreditPackCheckout,
  CreditReservation,
  CreditWalletRecord,
  StripeWebhookRecord,
} from '@/lib/billing/types'

function copy<T>(value: T): T {
  return structuredClone(value)
}

export class MemoryBillingStore implements BillingStore {
  private accounts = new Map<string, BillingAccount>()
  private wallets = new Map<string, CreditWalletRecord>()
  private ledger: CreditLedgerEntry[] = []
  private reservations = new Map<string, CreditReservation>()
  private checkouts = new Map<string, CreditPackCheckout>()
  private webhooks = new Map<string, StripeWebhookRecord>()

  async getAccount(bakeryId: string) {
    const account = [...this.accounts.values()].find(entry => entry.bakeryId === bakeryId)
    return account ? copy(account) : null
  }

  async findAccountByCustomer(stripeCustomerId: string) {
    if (!stripeCustomerId) return null
    const account = [...this.accounts.values()].find(entry => entry.stripeCustomerId === stripeCustomerId)
    return account ? copy(account) : null
  }

  async findAccountBySubscription(stripeSubscriptionId: string) {
    if (!stripeSubscriptionId) return null
    const account = [...this.accounts.values()].find(entry => entry.stripeSubscriptionId === stripeSubscriptionId)
    return account ? copy(account) : null
  }

  async saveAccount(account: BillingAccount) {
    this.accounts.set(account.id, copy(account))
    return copy(account)
  }

  async getWallet(bakeryId: string) {
    const wallet = this.wallets.get(bakeryId)
    return wallet ? copy(wallet) : null
  }

  async insertWallet(wallet: CreditWalletRecord) {
    if (this.wallets.has(wallet.bakeryId)) throw new Error('Wallet already exists')
    this.wallets.set(wallet.bakeryId, copy(wallet))
    return copy(wallet)
  }

  async compareAndSetWallet(bakeryId: string, expectedVersion: number, next: CreditWalletRecord) {
    const current = this.wallets.get(bakeryId)
    if (!current || current.version !== expectedVersion) return null
    this.wallets.set(bakeryId, copy(next))
    return copy(next)
  }

  async appendLedger(entry: CreditLedgerEntry) {
    if (this.ledger.some(row => row.bakeryId === entry.bakeryId && row.actionId === entry.actionId && row.kind === entry.kind)) {
      throw new Error('Ledger entry already exists')
    }
    this.ledger.push(copy(entry))
    return copy(entry)
  }

  async findLedgerByAction(bakeryId: string, actionId: string, kind: CreditLedgerEntry['kind']) {
    const entry = this.ledger.find(row => row.bakeryId === bakeryId && row.actionId === actionId && row.kind === kind)
    return entry ? copy(entry) : null
  }

  async listLedger(bakeryId: string, limit = 20) {
    return this.ledger
      .filter(row => row.bakeryId === bakeryId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit)
      .map(copy)
  }

  async getReservation(actionId: string) {
    const reservation = this.reservations.get(actionId)
    return reservation ? copy(reservation) : null
  }

  async insertReservation(reservation: CreditReservation) {
    if (this.reservations.has(reservation.actionId)) throw new Error('Reservation already exists')
    this.reservations.set(reservation.actionId, copy(reservation))
    return copy(reservation)
  }

  async saveReservation(reservation: CreditReservation) {
    this.reservations.set(reservation.actionId, copy(reservation))
    return copy(reservation)
  }

  async listOpenReservations(bakeryId: string) {
    return [...this.reservations.values()].filter(row => row.bakeryId === bakeryId && row.status === 'reserved').map(copy)
  }

  async listExpiredReservations(nowIso: string) {
    return [...this.reservations.values()].filter(row => row.status === 'reserved' && row.expiresAt <= nowIso).map(copy)
  }

  async getCheckout(id: string) {
    const checkout = this.checkouts.get(id)
    return checkout ? copy(checkout) : null
  }

  async findCheckoutByStripeId(stripeCheckoutId: string) {
    if (!stripeCheckoutId) return null
    const checkout = [...this.checkouts.values()].find(row => row.stripeCheckoutId === stripeCheckoutId)
    return checkout ? copy(checkout) : null
  }

  async findCheckoutByPaymentIntent(stripePaymentIntentId: string) {
    if (!stripePaymentIntentId) return null
    const checkout = [...this.checkouts.values()].find(row => row.stripePaymentIntentId === stripePaymentIntentId)
    return checkout ? copy(checkout) : null
  }

  async insertCheckout(checkout: CreditPackCheckout) {
    if (this.checkouts.has(checkout.id)) throw new Error('Checkout already exists')
    this.checkouts.set(checkout.id, copy(checkout))
    return copy(checkout)
  }

  async saveCheckout(checkout: CreditPackCheckout) {
    this.checkouts.set(checkout.id, copy(checkout))
    return copy(checkout)
  }

  async listOpenCheckouts(bakeryId: string) {
    return [...this.checkouts.values()].filter(row => row.bakeryId === bakeryId && (row.status === 'reserved' || row.status === 'open')).map(copy)
  }

  async committedPackSpendCents(bakeryId: string, periodStart: string) {
    return [...this.checkouts.values()]
      .filter(row => row.bakeryId === bakeryId && row.createdAt >= periodStart && (row.status === 'reserved' || row.status === 'open' || row.status === 'paid'))
      .reduce((total, row) => total + row.chargeCents, 0)
  }

  async getWebhook(id: string) {
    const record = this.webhooks.get(id)
    return record ? copy(record) : null
  }

  async insertWebhook(record: StripeWebhookRecord) {
    if (this.webhooks.has(record.id)) return null
    this.webhooks.set(record.id, copy(record))
    return copy(record)
  }

  async saveWebhook(record: StripeWebhookRecord) {
    this.webhooks.set(record.id, copy(record))
    return copy(record)
  }

  async purgeBakery(bakeryId: string) {
    for (const [id, account] of this.accounts) if (account.bakeryId === bakeryId) this.accounts.delete(id)
    this.wallets.delete(bakeryId)
    this.ledger = this.ledger.filter(row => row.bakeryId !== bakeryId)
    for (const [id, reservation] of this.reservations) if (reservation.bakeryId === bakeryId) this.reservations.delete(id)
    for (const [id, checkout] of this.checkouts) if (checkout.bakeryId === bakeryId) this.checkouts.delete(id)
    for (const [id, record] of this.webhooks) if (record.bakeryId === bakeryId) this.webhooks.delete(id)
  }

  async ensureIndexes() {
    return
  }
}
