import type {
  BillingAccount,
  CreditLedgerEntry,
  CreditPackCheckout,
  CreditReservation,
  CreditWalletRecord,
  StripeWebhookRecord,
} from '@/lib/billing/types'

export const BILLING_COLLECTIONS = [
  'billingAccounts',
  'creditWallets',
  'creditLedger',
  'creditReservations',
  'creditPackCheckouts',
  'stripeWebhookInbox',
] as const

export interface BillingStore {
  getAccount(bakeryId: string): Promise<BillingAccount | null>
  findAccountByCustomer(stripeCustomerId: string): Promise<BillingAccount | null>
  findAccountBySubscription(stripeSubscriptionId: string): Promise<BillingAccount | null>
  saveAccount(account: BillingAccount): Promise<BillingAccount>
  getWallet(bakeryId: string): Promise<CreditWalletRecord | null>
  insertWallet(wallet: CreditWalletRecord): Promise<CreditWalletRecord>
  compareAndSetWallet(bakeryId: string, expectedVersion: number, next: CreditWalletRecord): Promise<CreditWalletRecord | null>
  appendLedger(entry: CreditLedgerEntry): Promise<CreditLedgerEntry>
  findLedgerByAction(bakeryId: string, actionId: string, kind: CreditLedgerEntry['kind']): Promise<CreditLedgerEntry | null>
  listLedger(bakeryId: string, limit?: number): Promise<CreditLedgerEntry[]>
  getReservation(actionId: string): Promise<CreditReservation | null>
  insertReservation(reservation: CreditReservation): Promise<CreditReservation>
  saveReservation(reservation: CreditReservation): Promise<CreditReservation>
  listOpenReservations(bakeryId: string): Promise<CreditReservation[]>
  listExpiredReservations(nowIso: string): Promise<CreditReservation[]>
  getCheckout(id: string): Promise<CreditPackCheckout | null>
  findCheckoutByStripeId(stripeCheckoutId: string): Promise<CreditPackCheckout | null>
  findCheckoutByPaymentIntent(stripePaymentIntentId: string): Promise<CreditPackCheckout | null>
  insertCheckout(checkout: CreditPackCheckout): Promise<CreditPackCheckout>
  saveCheckout(checkout: CreditPackCheckout): Promise<CreditPackCheckout>
  listOpenCheckouts(bakeryId: string): Promise<CreditPackCheckout[]>
  committedPackSpendCents(bakeryId: string, periodStart: string): Promise<number>
  getWebhook(id: string): Promise<StripeWebhookRecord | null>
  insertWebhook(record: StripeWebhookRecord): Promise<StripeWebhookRecord | null>
  saveWebhook(record: StripeWebhookRecord): Promise<StripeWebhookRecord>
  purgeBakery(bakeryId: string): Promise<void>
  ensureIndexes(): Promise<void>
}
