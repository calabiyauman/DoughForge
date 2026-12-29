import { randomUUID } from 'node:crypto'
import { addonPurchaseEnabled, stagedAddonEntitlements } from '@/lib/billing/addons'
import { creditMeteringEnabled, packCheckoutEnabled, sandboxOrigin, sandboxTaxEnabled } from '@/lib/billing/config'
import { ensureWallet, grantPurchasedCredits, refreshWalletPeriod, walletLowBalance } from '@/lib/billing/ledger'
import { paidPlanActive, planName } from '@/lib/billing/plans'
import {
  ADDON_CATALOG,
  CREDIT_PACK_PRICE_CENTS,
  CREDIT_PACK_SIZE,
  includedCredits,
  quotePackPurchase,
} from '@/lib/billing/sandboxCatalog'
import type { BillingStore } from '@/lib/billing/store'
import { assertSandboxAccount, stripeSandbox } from '@/lib/billing/stripe'
import type { BakeryBillingView, BillingAccount, CreditPackCheckout } from '@/lib/billing/types'
import { assertMembershipAction } from '@/lib/workspace/authorization'
import { WorkspaceAuthError, WorkspaceError, WorkspaceForbiddenError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { resolveMembership } from '@/lib/workspace/service'
import type { WorkspaceStore } from '@/lib/workspace/store'
import type { WorkspaceActor } from '@/lib/workspace/types'

function requireActor(actor: WorkspaceActor | null): WorkspaceActor {
  if (!actor?.userId) throw new WorkspaceAuthError()
  return actor
}

async function membershipFor(store: WorkspaceStore, actor: WorkspaceActor | null, bakeryId: string | undefined, action: 'read-billing' | 'write-billing') {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) throw new WorkspaceForbiddenError()
  assertMembershipAction(membership, membership.bakeryId, action)
  return membership
}

async function viewFor(
  billing: BillingStore,
  bakeryId: string,
  canChangeBudget: boolean,
  env: Record<string, string | undefined> = process.env
): Promise<BakeryBillingView> {
  const account = await billing.getAccount(bakeryId)
  const now = new Date()
  let wallet = await ensureWallet(billing, bakeryId, now)
  if (account && paidPlanActive(account.subscriptionStatus) && account.planKey && account.subscriptionAnchor) {
    wallet = await refreshWalletPeriod(billing, bakeryId, account.planKey, account.subscriptionAnchor, now)
  }
  const allowance = account?.planKey ? includedCredits(account.planKey) : 0
  const committed = wallet.periodStart
    ? await billing.committedPackSpendCents(bakeryId, wallet.periodStart)
    : 0
  const activity = (await billing.listLedger(bakeryId, 20)).map(({ id, kind, actionCategory, credits, createdAt }) => ({
    id, kind, actionCategory, credits, createdAt,
  }))
  return {
    planKey: account?.planKey ?? '',
    planName: planName(account?.planKey ?? ''),
    interval: account?.interval ?? '',
    subscriptionStatus: account?.subscriptionStatus ?? 'none',
    periodStart: wallet.periodStart,
    periodEnd: wallet.periodEnd,
    includedRemaining: wallet.includedRemaining,
    purchasedRemaining: wallet.purchasedRemaining,
    includedAllowance: allowance,
    periodUsed: wallet.periodUsed,
    monthlyUsageCap: wallet.monthlyUsageCap,
    extraSpendLimitCents: wallet.extraSpendLimitCents,
    periodPackSpendCents: committed,
    remainingBudgetCents: Math.max(0, wallet.extraSpendLimitCents - committed),
    lowBalance: walletLowBalance(wallet, allowance),
    suspended: wallet.suspended,
    meteringEnabled: creditMeteringEnabled(env),
    packCheckoutEnabled: packCheckoutEnabled(env),
    canChangeBudget,
    activity,
  }
}

export async function getBakeryBilling(
  store: WorkspaceStore,
  billing: BillingStore,
  actor: WorkspaceActor | null,
  bakeryId?: string
) {
  const membership = await membershipFor(store, actor, bakeryId, 'read-billing')
  return {
    billing: await viewFor(billing, membership.bakeryId, membership.role === 'owner'),
    addons: stagedAddonEntitlements(),
  }
}

export function parseBudgetInput(value: unknown): { extraSpendLimitCents: number; monthlyUsageCap: number | null } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new WorkspaceValidationError(['Enter a monthly extra spending limit.'])
  }
  const record = value as Record<string, unknown>
  const extraSpendLimitCents = record.extraSpendLimitCents
  if (!Number.isSafeInteger(extraSpendLimitCents) || (extraSpendLimitCents as number) < 0) {
    throw new WorkspaceValidationError(['Enter a monthly extra spending limit in whole cents, or 0.'])
  }
  const cap = record.monthlyUsageCap
  if (cap != null && (!Number.isSafeInteger(cap) || (cap as number) < 0)) {
    throw new WorkspaceValidationError(['Enter a monthly usage cap in whole credits, or leave it empty.'])
  }
  return { extraSpendLimitCents: extraSpendLimitCents as number, monthlyUsageCap: cap == null || cap === '' ? null : cap as number }
}

export async function updateBakeryBudget(
  store: WorkspaceStore,
  billing: BillingStore,
  actor: WorkspaceActor | null,
  input: { extraSpendLimitCents: number; monthlyUsageCap: number | null },
  bakeryId?: string
) {
  const membership = await membershipFor(store, actor, bakeryId, 'write-billing')
  const wallet = await ensureWallet(billing, membership.bakeryId)
  const committed = await billing.committedPackSpendCents(membership.bakeryId, wallet.periodStart)
  if (input.extraSpendLimitCents < committed) {
    throw new WorkspaceValidationError(['The spending limit cannot be lower than packs already bought or still in checkout this month.'])
  }
  const saved = await billing.compareAndSetWallet(membership.bakeryId, wallet.version, {
    ...wallet,
    extraSpendLimitCents: input.extraSpendLimitCents,
    monthlyUsageCap: input.monthlyUsageCap,
    version: wallet.version + 1,
    updatedAt: new Date().toISOString(),
  })
  if (!saved) throw new WorkspaceError(409, 'wallet_conflict', 'Credits changed. Try again.')
  return getBakeryBilling(store, billing, actor, membership.bakeryId)
}

export function parsePackPurchaseInput(value: unknown): { quantity: number; confirm: boolean } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new WorkspaceValidationError(['Choose how many credit packs to buy.'])
  }
  const record = value as Record<string, unknown>
  const quantity = record.quantity
  if (!Number.isSafeInteger(quantity) || (quantity as number) < 1 || (quantity as number) > 20) {
    throw new WorkspaceValidationError(['Buy between 1 and 20 packs at a time.'])
  }
  if (record.confirm !== true) throw new WorkspaceValidationError(['Confirm the pack purchase before checkout.'])
  return { quantity: quantity as number, confirm: true }
}

async function ensureAccount(billing: BillingStore, bakeryId: string, userId: string): Promise<BillingAccount> {
  const existing = await billing.getAccount(bakeryId)
  if (existing?.stripeCustomerId) return existing
  await assertSandboxAccount()
  const customer = await stripeSandbox('customers', {
    'metadata[doughforge_bakery]': bakeryId,
    'metadata[doughforge_owner]': userId,
  }, `df-bakery-customer-${bakeryId}`) as { id?: string }
  if (!customer.id) throw new Error('Sandbox customer was not created')
  const now = new Date().toISOString()
  const account: BillingAccount = {
    id: existing?.id ?? randomUUID(),
    bakeryId,
    stripeCustomerId: customer.id,
    stripeSubscriptionId: existing?.stripeSubscriptionId ?? '',
    planKey: existing?.planKey ?? '',
    interval: existing?.interval ?? '',
    subscriptionStatus: existing?.subscriptionStatus ?? 'none',
    subscriptionAnchor: existing?.subscriptionAnchor ?? '',
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  }
  return billing.saveAccount(account)
}

export async function startCreditPackCheckout(
  store: WorkspaceStore,
  billing: BillingStore,
  actor: WorkspaceActor | null,
  input: { quantity: number; confirm: boolean },
  bakeryId?: string
) {
  const user = requireActor(actor)
  const membership = await membershipFor(store, actor, bakeryId, 'write-billing')
  if (!packCheckoutEnabled()) {
    throw new WorkspaceError(503, 'billing_unconfigured', 'Credit pack checkout is not available right now.')
  }
  const wallet = await ensureWallet(billing, membership.bakeryId)
  const committed = await billing.committedPackSpendCents(membership.bakeryId, wallet.periodStart)
  const quote = quotePackPurchase({
    quantity: input.quantity,
    committedSpendCents: committed,
    extraSpendLimitCents: wallet.extraSpendLimitCents,
  })
  if (!quote.allowed) {
    throw new WorkspaceValidationError(['This purchase would go over the monthly extra spending limit.'])
  }
  const now = new Date().toISOString()
  const checkout: CreditPackCheckout = {
    id: randomUUID(),
    bakeryId: membership.bakeryId,
    quantity: input.quantity,
    chargeCents: quote.chargeCents,
    credits: quote.credits,
    status: 'reserved',
    stripeCheckoutId: '',
    stripePaymentIntentId: '',
    createdAt: now,
    updatedAt: now,
  }
  await billing.insertCheckout(checkout)
  const origin = sandboxOrigin()
  if (!origin) throw new WorkspaceError(503, 'billing_unconfigured', 'Credit pack checkout is not available right now.')
  const account = await ensureAccount(billing, membership.bakeryId, user.userId)
  const pack = ADDON_CATALOG.find(entry => entry.key === 'ai_credit_pack')
  if (!pack) throw new Error('Credit pack price is missing')
  const session = await stripeSandbox('checkout/sessions', {
    customer: account.stripeCustomerId,
    mode: 'payment',
    success_url: `${origin}/workspace/settings/billing?pack=returned`,
    cancel_url: `${origin}/workspace/settings/billing?pack=canceled`,
    'line_items[0][price]': pack.priceId,
    'line_items[0][quantity]': String(input.quantity),
    'metadata[doughforge_bakery]': membership.bakeryId,
    'metadata[doughforge_checkout]': checkout.id,
    'payment_intent_data[metadata][doughforge_bakery]': membership.bakeryId,
    'payment_intent_data[metadata][doughforge_checkout]': checkout.id,
    billing_address_collection: 'required',
    'automatic_tax[enabled]': sandboxTaxEnabled() ? 'true' : 'false',
  }, checkout.id) as { id?: string; url?: string }
  if (!session.id || !session.url) throw new Error('Sandbox checkout was not created')
  await billing.saveCheckout({
    ...checkout,
    status: 'open',
    stripeCheckoutId: session.id,
    updatedAt: new Date().toISOString(),
  })
  return { checkoutId: checkout.id, url: session.url, credits: quote.credits, chargeCents: quote.chargeCents, packSize: CREDIT_PACK_SIZE, packPriceCents: CREDIT_PACK_PRICE_CENTS }
}

export async function fulfillPaidPackForTests(
  billing: BillingStore,
  bakeryId: string,
  checkoutId: string,
  sessionId: string
) {
  const checkout = await billing.getCheckout(checkoutId)
  if (!checkout || checkout.bakeryId !== bakeryId) throw new WorkspaceValidationError(['Checkout was not found.'])
  await grantPurchasedCredits(billing, bakeryId, `pack:${sessionId}`, checkout.credits)
  return billing.saveCheckout({ ...checkout, status: 'paid', stripeCheckoutId: sessionId, updatedAt: new Date().toISOString() })
}

export { addonPurchaseEnabled }
