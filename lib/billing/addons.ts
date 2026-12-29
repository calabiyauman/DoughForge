export const STAGED_ADDONS = [
  'competitor_monitoring',
  'additional_location',
  'automated_marketing',
  'market_intelligence',
] as const
export type StagedAddon = (typeof STAGED_ADDONS)[number]

export type AddonEntitlements = Record<StagedAddon, false>

/** Planned add-ons stay off until a later rollout. Purchase paths stay closed. */
export function stagedAddonEntitlements(): AddonEntitlements {
  return {
    competitor_monitoring: false,
    additional_location: false,
    automated_marketing: false,
    market_intelligence: false,
  }
}

export function addonPurchaseEnabled(addon: StagedAddon): boolean {
  switch (addon) {
    case 'competitor_monitoring':
    case 'additional_location':
    case 'automated_marketing':
    case 'market_intelligence':
      return false
    default: {
      const exhaustive: never = addon
      return exhaustive
    }
  }
}
