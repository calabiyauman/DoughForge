import type { CatalogItem, StorefrontSettings } from '@/lib/workspace/types'

export const PUBLIC_LINK_STATES = ['open', 'not_yet_open', 'expired'] as const
export type PublicLinkState = (typeof PUBLIC_LINK_STATES)[number]

export function publicLinkState(availableFrom: string, availableUntil: string, today: string): PublicLinkState {
  if (availableFrom && today < availableFrom) return 'not_yet_open'
  if (availableUntil && today > availableUntil) return 'expired'
  return 'open'
}

export function shopLinkState(storefront: StorefrontSettings, today: string): PublicLinkState {
  return publicLinkState(storefront.shopAvailableFrom, storefront.shopAvailableUntil, today)
}

export function siteLinkState(storefront: StorefrontSettings, today: string): PublicLinkState {
  return publicLinkState(storefront.siteAvailableFrom, storefront.siteAvailableUntil, today)
}

export function seasonalWindowIsConfigured(storefront: StorefrontSettings): boolean {
  return Boolean(storefront.seasonalStartsOn && storefront.seasonalEndsOn)
}

export function seasonalWindowIsOpen(storefront: StorefrontSettings, today: string): boolean {
  if (!seasonalWindowIsConfigured(storefront)) return false
  return today >= storefront.seasonalStartsOn && today <= storefront.seasonalEndsOn
}

export function catalogItemIsPubliclyListed(
  item: Pick<CatalogItem, 'listedOnShop' | 'seasonal'>,
  seasonalOpen: boolean
): boolean {
  if (!item.listedOnShop) return false
  if (!item.seasonal) return true
  return seasonalOpen
}

export function publicStorefrontHeadline(storefront: StorefrontSettings, today: string): string {
  if (seasonalWindowIsOpen(storefront, today) && storefront.seasonalHeadline) {
    return storefront.seasonalHeadline
  }
  return storefront.headline
}

export function expiredShopMessage(state: Exclude<PublicLinkState, 'open'>): string {
  switch (state) {
    case 'not_yet_open':
      return 'This bakery shop is not open yet.'
    case 'expired':
      return 'This bakery shop link has expired.'
    default: {
      const exhaustive: never = state
      return exhaustive
    }
  }
}

export function expiredSiteMessage(state: Exclude<PublicLinkState, 'open'>): string {
  switch (state) {
    case 'not_yet_open':
      return 'This bakery site is not open yet.'
    case 'expired':
      return 'This bakery site link has expired.'
    default: {
      const exhaustive: never = state
      return exhaustive
    }
  }
}
