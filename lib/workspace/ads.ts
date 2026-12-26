import type { BakeryAdsSettings, PublicBakeryAdsTags } from '@/lib/workspace/types'
import { DEFAULT_BAKERY_ADS, toPublicBakeryAdsTags } from '@/lib/workspace/profile'

const META_PIXEL_PATTERN = /^\d{5,20}$/
const GOOGLE_ADS_PATTERN = /^AW-\d{6,12}$/
const GOOGLE_LABEL_PATTERN = /^[A-Za-z0-9_-]{1,40}$/

export function emptyBakeryAds(): BakeryAdsSettings {
  return { ...DEFAULT_BAKERY_ADS }
}

export function isMetaPixelId(value: string): boolean {
  return META_PIXEL_PATTERN.test(value)
}

export function isGoogleAdsId(value: string): boolean {
  return GOOGLE_ADS_PATTERN.test(value)
}

export function isGoogleConversionLabel(value: string): boolean {
  return GOOGLE_LABEL_PATTERN.test(value)
}

export function sanitizeBakeryAds(input: Partial<BakeryAdsSettings> | undefined): BakeryAdsSettings {
  const metaPixelId = typeof input?.metaPixelId === 'string' ? input.metaPixelId.trim() : ''
  const googleAdsId = typeof input?.googleAdsId === 'string' ? input.googleAdsId.trim().toUpperCase() : ''
  const googleConversionLabel = typeof input?.googleConversionLabel === 'string' ? input.googleConversionLabel.trim() : ''
  return {
    metaPixelId: metaPixelId && isMetaPixelId(metaPixelId) ? metaPixelId : '',
    googleAdsId: googleAdsId && isGoogleAdsId(googleAdsId) ? googleAdsId : '',
    googleConversionLabel: googleConversionLabel && isGoogleConversionLabel(googleConversionLabel) ? googleConversionLabel : '',
  }
}

export function bakeryAdsAreConfigured(ads: BakeryAdsSettings | PublicBakeryAdsTags | undefined): boolean {
  const tags = toPublicBakeryAdsTags(ads)
  return Boolean(tags.metaPixelId || tags.googleAdsId)
}

export function bakeryAdsTagsShouldLoad(
  consentGranted: boolean,
  tags: PublicBakeryAdsTags | undefined
): boolean {
  return consentGranted && bakeryAdsAreConfigured(tags)
}
