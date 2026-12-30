import { normalizeLocationCapacities } from '@/lib/workspace/capacity'
import type { Bakery, BakeryAdsSettings, BakeryGoals, CatalogItem, CatalogItemInput, PublicBakeryAdsTags, PublicCatalogItem, PublicShopRequestReceipt, ShopRequest, StorefrontSettings } from '@/lib/workspace/types'

export const DEFAULT_BAKERY_GOALS: BakeryGoals = {
  weeklyOrders: 40,
  weeklyRevenueCents: 120000,
}

export const DEFAULT_BAKERY_ADS: BakeryAdsSettings = {
  metaPixelId: '',
  googleAdsId: '',
  googleConversionLabel: '',
}

export const DEFAULT_STOREFRONT: Omit<StorefrontSettings, 'slug'> = {
  enabled: true,
  headline: 'Browse cakes, cupcakes, and cookies',
  intro: 'Choose a treat to customize. This sends a request, not a payment. We confirm availability and pricing, then typically reply within one business day.',
  banner: '',
  earliestRequestDate: '',
  pickupNote: 'Pickup at the bakery during open hours.',
  deliveryNote: 'Local delivery by arrangement.',
  deliveryFeeCents: 1000,
  freeDeliveryOverCents: 2500,
  depositPercent: 0,
  replyNote: 'No payment is taken here. After you request this order, we confirm timing, availability, and final pricing.',
  siteEnabled: true,
  about: '',
  importedFromUrl: '',
  shopAvailableFrom: '',
  shopAvailableUntil: '',
  siteAvailableFrom: '',
  siteAvailableUntil: '',
  seasonalStartsOn: '',
  seasonalEndsOn: '',
  seasonalHeadline: '',
  pickupWindows: {},
  dailyItemLimits: {},
  showRemaining: false,
  autoConfirmFixed: false,
  pickupReminders: false,
}

export function slugifyBakeryName(name: string, bakeryId: string): string {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'bakery'
  return `${base}-${bakeryId.slice(0, 8)}`
}

export function defaultStorefront(name: string, bakeryId: string): StorefrontSettings {
  return {
    slug: slugifyBakeryName(name, bakeryId),
    ...DEFAULT_STOREFRONT,
  }
}

export function normalizeBakery(bakery: Bakery): Bakery {
  return {
    ...bakery,
    goals: bakery.goals ?? DEFAULT_BAKERY_GOALS,
    voiceSample: bakery.voiceSample ?? '',
    defaultLeadTimeHours: Number.isFinite(bakery.defaultLeadTimeHours) ? bakery.defaultLeadTimeHours : 24,
    storefront: {
      ...defaultStorefront(bakery.name, bakery.id),
      ...bakery.storefront,
      slug: bakery.storefront?.slug || slugifyBakeryName(bakery.name, bakery.id),
      depositPercent: Number.isFinite(bakery.storefront?.depositPercent) ? bakery.storefront.depositPercent : 0,
      siteEnabled: bakery.storefront?.siteEnabled !== false,
      about: bakery.storefront?.about ?? '',
      importedFromUrl: bakery.storefront?.importedFromUrl ?? '',
      shopAvailableFrom: bakery.storefront?.shopAvailableFrom ?? '',
      shopAvailableUntil: bakery.storefront?.shopAvailableUntil ?? '',
      siteAvailableFrom: bakery.storefront?.siteAvailableFrom ?? '',
      siteAvailableUntil: bakery.storefront?.siteAvailableUntil ?? '',
      seasonalStartsOn: bakery.storefront?.seasonalStartsOn ?? '',
      seasonalEndsOn: bakery.storefront?.seasonalEndsOn ?? '',
      seasonalHeadline: bakery.storefront?.seasonalHeadline ?? '',
      pickupWindows: bakery.storefront?.pickupWindows ?? {},
      dailyItemLimits: bakery.storefront?.dailyItemLimits ?? {},
      showRemaining: bakery.storefront?.showRemaining === true,
      autoConfirmFixed: bakery.storefront?.autoConfirmFixed === true,
      pickupReminders: bakery.storefront?.pickupReminders === true,
    },
    ads: {
      metaPixelId: bakery.ads?.metaPixelId ?? '',
      googleAdsId: bakery.ads?.googleAdsId ?? '',
      googleConversionLabel: bakery.ads?.googleConversionLabel ?? '',
    },
  }
}

export function toPublicBakeryAdsTags(ads: BakeryAdsSettings | undefined): PublicBakeryAdsTags {
  return {
    metaPixelId: ads?.metaPixelId ?? '',
    googleAdsId: ads?.googleAdsId ?? '',
    googleConversionLabel: ads?.googleConversionLabel ?? '',
  }
}

export function noticeFromLeadTime(leadTimeHours: number): string {
  if (leadTimeHours >= 120) return `Requires ${Math.round(leadTimeHours / 24)}-day notice`
  if (leadTimeHours >= 48) return `Requires ${leadTimeHours}-hour notice`
  if (leadTimeHours > 0) return `Requires ${leadTimeHours}-hour notice`
  return 'Available by request'
}

export function completeCatalogInput(input: CatalogItemInput): Required<CatalogItemInput> {
  return {
    name: input.name,
    priceCents: input.priceCents,
    costCents: input.costCents ?? null,
    photoUrl: input.photoUrl,
    photoId: input.photoId,
    dailyCapacity: input.dailyCapacity,
    locationCapacities: normalizeLocationCapacities(input.locationCapacities),
    leadTimeHours: input.leadTimeHours,
    description: input.description?.trim() ?? '',
    category: input.category?.trim() || 'Bakery',
    occasion: input.occasion?.trim() ?? '',
    priceNote: input.priceNote?.trim() ?? '',
    noticeLabel: input.noticeLabel?.trim() || noticeFromLeadTime(input.leadTimeHours),
    fulfillment: input.fulfillment ?? 'both',
    listedOnShop: input.listedOnShop ?? true,
    seasonal: input.seasonal === true,
    ctaLabel: input.ctaLabel?.trim() || 'Add to request',
    pricingType: input.pricingType === 'fixed' ? 'fixed' : 'starting_at',
    availableWeekdays: input.availableWeekdays ?? [],
    availableFrom: input.availableFrom ?? '',
    availableUntil: input.availableUntil ?? '',
    orderBy: input.orderBy ?? '',
  }
}

export const PRODUCT_CHANGED = 'This product changed since you opened it. Reload to see the current version, then try again.'

export function normalizeCatalogItem(item: CatalogItem): CatalogItem {
  const completed = completeCatalogInput(item)
  return {
    ...item,
    ...completed,
    photoUrl: item.photoUrl ?? '',
    photoId: item.photoId ?? '',
    costCents: item.costCents ?? null,
    locationCapacities: normalizeLocationCapacities(item.locationCapacities),
  }
}

export function normalizeShopRequest(request: ShopRequest): ShopRequest {
  return {
    ...request,
    locationId: request.locationId ?? '',
    locationName: request.locationName ?? '',
  }
}

export function toPublicCatalogItem(item: CatalogItem): PublicCatalogItem {
  return {
    id: item.id,
    name: item.name,
    priceCents: item.priceCents,
    photoUrl: item.photoUrl,
    photoId: item.photoId,
    leadTimeHours: item.leadTimeHours,
    description: item.description,
    category: item.category,
    occasion: item.occasion,
    priceNote: item.priceNote,
    noticeLabel: item.noticeLabel,
    fulfillment: item.fulfillment,
    ctaLabel: item.ctaLabel,
    pricingType: item.pricingType === 'fixed' ? 'fixed' : 'starting_at',
    availableWeekdays: item.availableWeekdays ?? [],
    availableFrom: item.availableFrom ?? '',
    availableUntil: item.availableUntil ?? '',
    orderBy: item.orderBy ?? '',
  }
}

export function toPublicShopRequestReceipt(request: ShopRequest): PublicShopRequestReceipt {
  return {
    id: request.id,
    customerName: request.customerName,
    fulfillment: request.fulfillment,
    preferredDate: request.preferredDate,
    pickupWindow: request.pickupWindow || '',
    locationName: request.locationName ?? '',
    items: request.items,
    estimatedSubtotalCents: request.estimatedSubtotalCents,
    estimatedDeliveryFeeCents: request.estimatedDeliveryFeeCents,
    status: request.status,
  }
}
