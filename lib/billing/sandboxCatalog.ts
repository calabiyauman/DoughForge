/**
 * DoughForge hybrid pricing v1. These product/price IDs belong exclusively to
 * acct_1UrPnJAKeisHAGoB (sandbox). Never use them for live Checkout.
 */
export const HYBRID_PRICING_VERSION = 'hybrid_v1' as const
export const SANDBOX_STRIPE_ACCOUNT_ID = 'acct_1UrPnJAKeisHAGoB' as const

export const PLAN_CATALOG = [
  {
    "key": "cottage",
    "name": "Cottage",
    "creditsPerMonth": 200,
    "productId": "prod_VtUovbhBcG2LUc",
    "monthly": {
      "priceId": "price_1UrhoXAKeisHAGoB5T2J4nVL",
      "amountCents": 7900
    },
    "annual": {
      "priceId": "price_1UrhpnAKeisHAGoBRMMLrtjq",
      "amountCents": 79000
    }
  },
  {
    "key": "professional",
    "name": "Professional",
    "creditsPerMonth": 600,
    "productId": "prod_VtUoGbqLa98sMR",
    "monthly": {
      "priceId": "price_1UrhokAKeisHAGoBvRRdmkzK",
      "amountCents": 17900
    },
    "annual": {
      "priceId": "price_1Urhq7AKeisHAGoBUn9QRnSx",
      "amountCents": 179000
    }
  },
  {
    "key": "multi_location",
    "name": "Multi-Location",
    "creditsPerMonth": 1200,
    "productId": "prod_VtUo55ohByjZxc",
    "monthly": {
      "priceId": "price_1UrhoqAKeisHAGoBGHttxJUK",
      "amountCents": 29900
    },
    "annual": {
      "priceId": "price_1UrhqKAKeisHAGoBtQDKcPPW",
      "amountCents": 299000
    }
  }
] as const

export const ADDON_CATALOG = [
  {
    "key": "ai_credit_pack",
    "name": "DoughForge AI Credits (100 credits)",
    "amountCents": 2000,
    "interval": null,
    "productId": "df_ai_credit_pack_sandbox",
    "priceId": "price_1UribeAKeisHAGoB52M4bNBL",
    "releaseStatus": "planned"
  },
  {
    "key": "competitor_monitoring",
    "name": "DoughForge Automated Competitor Monitoring",
    "amountCents": 2900,
    "interval": "month",
    "productId": "df_competitor_monitoring_sandbox",
    "priceId": "price_1UribiAKeisHAGoB94VAFqRj",
    "releaseStatus": "planned"
  },
  {
    "key": "additional_location",
    "name": "DoughForge Additional Bakery Location",
    "amountCents": 4900,
    "interval": "month",
    "productId": "df_additional_location_sandbox",
    "priceId": "price_1UribmAKeisHAGoBpSlUohcs",
    "releaseStatus": "planned"
  },
  {
    "key": "automated_marketing",
    "name": "DoughForge Automated Marketing Campaigns",
    "amountCents": 4900,
    "interval": "month",
    "productId": "df_automated_marketing_sandbox",
    "priceId": "price_1UribpAKeisHAGoB5ZVVl7zc",
    "releaseStatus": "planned"
  },
  {
    "key": "market_intelligence",
    "name": "DoughForge Advanced Market Intelligence",
    "amountCents": 7900,
    "interval": "month",
    "productId": "df_market_intelligence_sandbox",
    "priceId": "price_1UribtAKeisHAGoB97984RDB",
    "releaseStatus": "planned"
  }
] as const

export const plans = PLAN_CATALOG.flatMap(plan => [
  { key: plan.key, name: plan.name, creditsPerMonth: plan.creditsPerMonth, interval: 'month' as const, id: plan.monthly.priceId, amountCents: plan.monthly.amountCents, amount: plan.monthly.amountCents / 100 },
  { key: plan.key, name: plan.name, creditsPerMonth: plan.creditsPerMonth, interval: 'year' as const, id: plan.annual.priceId, amountCents: plan.annual.amountCents, amount: plan.annual.amountCents / 100 },
])

export const SANDBOX_CATALOG_PRICES = [
  ...plans.map(({ id, amountCents, interval }) => ({ id, amountCents, interval })),
  ...ADDON_CATALOG.map(({ priceId, amountCents, interval }) => ({ id: priceId, amountCents, interval })),
]

export type PlanKey = typeof PLAN_CATALOG[number]['key']
export function includedCredits(plan: PlanKey): number {
  const match = PLAN_CATALOG.find(entry => entry.key === plan)
  if (!match) throw new Error('Unknown plan')
  return match.creditsPerMonth
}

export const CREDIT_COSTS = {
  business_question: 1,
  social_post: 2,
  recipe_development: 3,
  marketing_image: 5,
  local_market_research: 10,
  marketing_campaign: 15,
  expansion_analysis: 20,
} as const

export type CreditAction = keyof typeof CREDIT_COSTS
export const CREDIT_PACK_SIZE = 100
export const CREDIT_PACK_PRICE_CENTS = 2000
export const PROPOSED_OVERAGE_CENTS_PER_CREDIT = 20

function assertCredits(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('Credits must be a nonnegative safe integer')
}

/** Quote only. This function cannot bill a customer or authorize paid overage. */
export function quoteUsage(plan: PlanKey, usedCredits: number) {
  assertCredits(usedCredits)
  const included = includedCredits(plan)
  const additional = Math.max(0, usedCredits - included)
  const additionalCents = additional * PROPOSED_OVERAGE_CENTS_PER_CREDIT
  if (!Number.isSafeInteger(additionalCents)) throw new Error('Usage quote exceeds supported range')
  return { included, usedCredits, additional, additionalCents }
}

export type CreditWallet = Readonly<{ included: number; purchased: number }>

/**
 * Pure debit calculation for a successful, uniquely identified AI action.
 * Included credits expire and are consumed first. Purchased credits are separate.
 * No overspending or automatic overages. Persist atomically against the wallet
 * version, with an idempotent action reservation and completion ledger, before
 * enabling this in production. Never trust client-provided balances.
 */
export function calculateDebit(wallet: CreditWallet, action: CreditAction) {
  assertCredits(wallet.included)
  assertCredits(wallet.purchased)
  if (!Object.prototype.hasOwnProperty.call(CREDIT_COSTS, action)) throw new Error('Unknown credit action')
  const cost = CREDIT_COSTS[action]
  const fromIncluded = Math.min(wallet.included, cost)
  const fromPurchased = cost - fromIncluded
  if (fromPurchased > wallet.purchased) {
    return { allowed: false as const, cost, shortfall: fromPurchased - wallet.purchased, wallet }
  }
  return {
    allowed: true as const, cost, fromIncluded, fromPurchased,
    wallet: { included: wallet.included - fromIncluded, purchased: wallet.purchased - fromPurchased },
  }
}
