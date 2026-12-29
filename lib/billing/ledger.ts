import { randomUUID } from 'node:crypto'
import {
  calculateDebit,
  CREDIT_COSTS,
  DEFAULT_EXTRA_SPEND_LIMIT_CENTS,
  HYBRID_PRICING_VERSION,
  includedCredits,
  type CreditAction,
  type PlanKey,
} from '@/lib/billing/sandboxCatalog'
import { creditPeriodContaining, periodHasEnded } from '@/lib/billing/period'
import type { BillingStore } from '@/lib/billing/store'
import type { CreditReservation, CreditWalletRecord, LedgerKind } from '@/lib/billing/types'
import { WorkspaceError, WorkspaceValidationError } from '@/lib/workspace/errors'

export const RESERVATION_TTL_MS = 15 * 60 * 1000
const LOW_BALANCE_CREDITS = 20

function nowIso(now = new Date()) {
  return now.toISOString()
}

function emptyWallet(bakeryId: string, now: string): CreditWalletRecord {
  return {
    id: randomUUID(),
    bakeryId,
    planKey: '',
    includedRemaining: 0,
    purchasedRemaining: 0,
    reservedIncluded: 0,
    reservedPurchased: 0,
    periodStart: now,
    periodEnd: now,
    periodUsed: 0,
    monthlyUsageCap: null,
    extraSpendLimitCents: DEFAULT_EXTRA_SPEND_LIMIT_CENTS,
    periodPackSpendCents: 0,
    version: 1,
    suspended: false,
    updatedAt: now,
  }
}

async function ledger(
  store: BillingStore,
  bakeryId: string,
  kind: LedgerKind,
  actionId: string,
  credits: number,
  fromIncluded: number,
  fromPurchased: number,
  actionCategory: string,
  now: string
) {
  const existing = await store.findLedgerByAction(bakeryId, actionId, kind)
  if (existing) return existing
  return store.appendLedger({
    id: randomUUID(),
    bakeryId,
    kind,
    actionId,
    pricingRevision: HYBRID_PRICING_VERSION,
    actionCategory,
    credits,
    fromIncluded,
    fromPurchased,
    providerCostCents: null,
    createdAt: now,
  })
}

export async function ensureWallet(store: BillingStore, bakeryId: string, now = new Date()): Promise<CreditWalletRecord> {
  const existing = await store.getWallet(bakeryId)
  if (existing) return existing
  try {
    return await store.insertWallet(emptyWallet(bakeryId, nowIso(now)))
  } catch {
    const created = await store.getWallet(bakeryId)
    if (!created) throw new Error('Wallet could not be created')
    return created
  }
}

async function cas(store: BillingStore, wallet: CreditWalletRecord, next: CreditWalletRecord) {
  const saved = await store.compareAndSetWallet(wallet.bakeryId, wallet.version, { ...next, version: wallet.version + 1 })
  if (!saved) throw new WorkspaceError(409, 'wallet_conflict', 'Credits changed. Try again.')
  return saved
}

export async function refreshWalletPeriod(
  store: BillingStore,
  bakeryId: string,
  planKey: PlanKey | '',
  anchorIso: string,
  now = new Date()
): Promise<CreditWalletRecord> {
  await recoverAbandonedReservations(store, now)
  let wallet = await ensureWallet(store, bakeryId, now)
  if (!planKey || !anchorIso) return wallet
  const period = creditPeriodContaining(anchorIso, now)
  const ended = !wallet.periodEnd || periodHasEnded(wallet.periodEnd, now) || wallet.periodStart !== period.start
  if (!ended && wallet.planKey === planKey) return wallet
  const included = includedCredits(planKey)
  const next = await cas(store, wallet, {
    ...wallet,
    planKey,
    includedRemaining: included,
    reservedIncluded: 0,
    periodStart: period.start,
    periodEnd: period.end,
    periodUsed: 0,
    periodPackSpendCents: 0,
    updatedAt: nowIso(now),
  })
  await ledger(store, bakeryId, ended && wallet.planKey ? 'reset' : 'grant_included', `period:${period.start}`, included, included, 0, 'included', nowIso(now))
  return next
}

export async function recoverAbandonedReservations(store: BillingStore, now = new Date()) {
  const expired = await store.listExpiredReservations(nowIso(now))
  for (const reservation of expired) {
    await releaseReservation(store, reservation.bakeryId, reservation.actionId, now)
  }
}

export async function reserveCredits(
  store: BillingStore,
  bakeryId: string,
  actionId: string,
  action: CreditAction,
  now = new Date()
): Promise<CreditReservation> {
  if (!actionId.trim()) throw new WorkspaceValidationError(['A credit action ID is required.'])
  if (!Object.prototype.hasOwnProperty.call(CREDIT_COSTS, action)) throw new WorkspaceValidationError(['Unknown credit action.'])
  await recoverAbandonedReservations(store, now)
  const existing = await store.getReservation(actionId)
  if (existing) {
    if (existing.bakeryId !== bakeryId) throw new WorkspaceError(409, 'reservation_conflict', 'That credit action belongs to another bakery.')
    return existing
  }
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const wallet = await ensureWallet(store, bakeryId, now)
    if (wallet.suspended || wallet.purchasedRemaining < 0) {
      throw new WorkspaceError(402, 'credits_suspended', 'AI credits are paused until a refunded pack is settled.')
    }
    const debit = calculateDebit(
      { included: wallet.includedRemaining, purchased: wallet.purchasedRemaining },
      action,
      wallet.monthlyUsageCap == null ? undefined : { used: wallet.periodUsed, limit: wallet.monthlyUsageCap }
    )
    if (!debit.allowed) {
      if ('reason' in debit && debit.reason === 'usage_limit') {
        throw new WorkspaceError(402, 'usage_limit', 'This bakery has reached its monthly AI usage cap.')
      }
      throw new WorkspaceError(402, 'insufficient_credits', 'This bakery does not have enough AI credits.')
    }
    try {
      const saved = await cas(store, wallet, {
        ...wallet,
        includedRemaining: debit.wallet.included,
        purchasedRemaining: debit.wallet.purchased,
        reservedIncluded: wallet.reservedIncluded + debit.fromIncluded,
        reservedPurchased: wallet.reservedPurchased + debit.fromPurchased,
        updatedAt: nowIso(now),
      })
      const reservation: CreditReservation = {
        id: randomUUID(),
        bakeryId,
        actionId,
        actionCategory: action,
        credits: debit.cost,
        fromIncluded: debit.fromIncluded,
        fromPurchased: debit.fromPurchased,
        status: 'reserved',
        expiresAt: new Date(now.getTime() + RESERVATION_TTL_MS).toISOString(),
        createdAt: nowIso(now),
        updatedAt: nowIso(now),
      }
      await store.insertReservation(reservation)
      await ledger(store, bakeryId, 'reserve', actionId, debit.cost, debit.fromIncluded, debit.fromPurchased, action, nowIso(now))
      return reservation
    } catch (error) {
      if (error instanceof WorkspaceError && error.code === 'wallet_conflict') continue
      const raced = await store.getReservation(actionId)
      if (raced) return raced
      throw error
    }
  }
  throw new WorkspaceError(409, 'wallet_conflict', 'Credits changed. Try again.')
}

export async function captureReservation(store: BillingStore, bakeryId: string, actionId: string, now = new Date()) {
  const reservation = await store.getReservation(actionId)
  if (!reservation || reservation.bakeryId !== bakeryId) throw new WorkspaceValidationError(['That credit reservation was not found.'])
  if (reservation.status === 'captured') return reservation
  if (reservation.status !== 'reserved') throw new WorkspaceError(409, 'reservation_closed', 'That credit reservation is no longer open.')
  const wallet = await ensureWallet(store, bakeryId, now)
  await cas(store, wallet, {
    ...wallet,
    reservedIncluded: Math.max(0, wallet.reservedIncluded - reservation.fromIncluded),
    reservedPurchased: Math.max(0, wallet.reservedPurchased - reservation.fromPurchased),
    periodUsed: wallet.periodUsed + reservation.credits,
    updatedAt: nowIso(now),
  })
  const captured = await store.saveReservation({ ...reservation, status: 'captured', updatedAt: nowIso(now) })
  await ledger(store, bakeryId, 'capture', actionId, reservation.credits, reservation.fromIncluded, reservation.fromPurchased, reservation.actionCategory, nowIso(now))
  return captured
}

export async function releaseReservation(store: BillingStore, bakeryId: string, actionId: string, now = new Date()) {
  const reservation = await store.getReservation(actionId)
  if (!reservation || reservation.bakeryId !== bakeryId) return null
  if (reservation.status !== 'reserved') return reservation
  const wallet = await ensureWallet(store, bakeryId, now)
  await cas(store, wallet, {
    ...wallet,
    includedRemaining: wallet.includedRemaining + reservation.fromIncluded,
    purchasedRemaining: wallet.purchasedRemaining + reservation.fromPurchased,
    reservedIncluded: Math.max(0, wallet.reservedIncluded - reservation.fromIncluded),
    reservedPurchased: Math.max(0, wallet.reservedPurchased - reservation.fromPurchased),
    updatedAt: nowIso(now),
  })
  const released = await store.saveReservation({ ...reservation, status: 'released', updatedAt: nowIso(now) })
  await ledger(store, bakeryId, 'release', actionId, reservation.credits, reservation.fromIncluded, reservation.fromPurchased, reservation.actionCategory, nowIso(now))
  return released
}

export async function grantPurchasedCredits(
  store: BillingStore,
  bakeryId: string,
  actionId: string,
  credits: number,
  now = new Date()
) {
  if (!Number.isSafeInteger(credits) || credits <= 0) throw new WorkspaceValidationError(['Purchased credits must be a positive whole number.'])
  const existing = await store.findLedgerByAction(bakeryId, actionId, 'grant_purchased')
  if (existing) return ensureWallet(store, bakeryId, now)
  const wallet = await ensureWallet(store, bakeryId, now)
  const purchasedRemaining = wallet.purchasedRemaining + credits
  const next = await cas(store, wallet, {
    ...wallet,
    purchasedRemaining,
    suspended: purchasedRemaining < 0,
    updatedAt: nowIso(now),
  })
  await ledger(store, bakeryId, 'grant_purchased', actionId, credits, 0, credits, 'credit_pack', nowIso(now))
  return next
}

export async function reversePurchasedCredits(
  store: BillingStore,
  bakeryId: string,
  actionId: string,
  credits: number,
  now = new Date()
) {
  if (!Number.isSafeInteger(credits) || credits <= 0) throw new WorkspaceValidationError(['Refunded credits must be a positive whole number.'])
  const existing = await store.findLedgerByAction(bakeryId, actionId, 'refund')
  if (existing) return ensureWallet(store, bakeryId, now)
  const wallet = await ensureWallet(store, bakeryId, now)
  const purchasedRemaining = wallet.purchasedRemaining - credits
  const next = await cas(store, wallet, {
    ...wallet,
    purchasedRemaining,
    suspended: purchasedRemaining < 0,
    updatedAt: nowIso(now),
  })
  await ledger(store, bakeryId, 'refund', actionId, credits, 0, credits, 'credit_pack', nowIso(now))
  return next
}

export function walletLowBalance(wallet: CreditWalletRecord, allowance: number) {
  const remaining = Math.max(0, wallet.includedRemaining) + Math.max(0, wallet.purchasedRemaining)
  return remaining <= LOW_BALANCE_CREDITS || (allowance > 0 && remaining / allowance <= 0.1)
}
