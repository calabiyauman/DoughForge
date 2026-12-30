import { isMetaPixelId } from '@/lib/workspace/ads'
import { MARKETING_CONSENT_STORAGE_KEY } from '@/lib/workspace/analytics'
import type { PublicBakeryAdsTags } from '@/lib/workspace/types'

export type ShopMetaEvent = 'ViewContent' | 'AddToCart' | 'InitiateCheckout' | 'Lead'

// The same per-bakery choice used by BakeryAdsTags. Never send names, email, phone or notes.
export function shopConsentKey(slug: string, tags: PublicBakeryAdsTags): string {
  return [MARKETING_CONSENT_STORAGE_KEY, slug, tags.metaPixelId, tags.googleAdsId].join(':')
}

export function trackShopEvent(slug: string, tags: PublicBakeryAdsTags, event: ShopMetaEvent, details: Record<string, unknown> = {}): void {
  if (typeof window === 'undefined' || !isMetaPixelId(tags.metaPixelId)) return
  try {
    if (window.localStorage.getItem(shopConsentKey(slug, tags)) !== 'granted') return
    if (!document.getElementById('df-meta-pixel')) return
    const fbq = (window as Window & { fbq?: (...args: unknown[]) => void }).fbq
    fbq?.('trackSingle', tags.metaPixelId, event, details)
  } catch {
    // Ordering must work when browser storage or ad measurement is unavailable.
  }
}
