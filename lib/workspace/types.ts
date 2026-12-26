export const MEMBERSHIP_ROLES = ['owner', 'manager', 'employee'] as const
export type MembershipRole = (typeof MEMBERSHIP_ROLES)[number]

export const BAKERY_TONES = ['Warm', 'Direct', 'Playful'] as const
export type BakeryTone = (typeof BAKERY_TONES)[number]

export const CAMPAIGN_STATUSES = ['draft', 'approved'] as const
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number]

export const WEEKDAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const
export type Weekday = (typeof WEEKDAYS)[number]

export interface BakeryHours {
  day: Weekday
  closed: boolean
  open: string
  close: string
}

export interface BakeryBranding {
  primaryColor: string
}

export interface BakeryGoals {
  weeklyOrders: number
  weeklyRevenueCents: number
}

export const FULFILLMENT_TYPES = ['pickup', 'local_delivery'] as const
export type FulfillmentType = (typeof FULFILLMENT_TYPES)[number]

export const ITEM_FULFILLMENT = ['pickup', 'local_delivery', 'both'] as const
export type ItemFulfillment = (typeof ITEM_FULFILLMENT)[number]

export const REQUEST_STATUSES = ['waitlisted', 'requested', 'confirmed', 'ready', 'completed', 'declined'] as const
export type RequestStatus = (typeof REQUEST_STATUSES)[number]

export const INVOICE_STATUSES = ['open', 'deposit_recorded', 'recorded_paid', 'void'] as const
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number]

export const INGREDIENT_UNITS = ['g', 'kg', 'oz', 'lb', 'ml', 'l', 'each', 'cup', 'tbsp', 'tsp'] as const
export type IngredientUnit = (typeof INGREDIENT_UNITS)[number]

export const INVENTORY_EVENT_KINDS = ['purchase', 'waste'] as const
export type InventoryEventKind = (typeof INVENTORY_EVENT_KINDS)[number]

export interface StorefrontSettings {
  slug: string
  enabled: boolean
  headline: string
  intro: string
  banner: string
  earliestRequestDate: string
  pickupNote: string
  deliveryNote: string
  deliveryFeeCents: number
  freeDeliveryOverCents: number
  depositPercent: number
  replyNote: string
  siteEnabled: boolean
  about: string
  importedFromUrl: string
}

export interface Bakery {
  id: string
  name: string
  timezone: string
  tone: BakeryTone
  branding: BakeryBranding
  hours: BakeryHours[]
  goals: BakeryGoals
  voiceSample: string
  defaultLeadTimeHours: number
  storefront: StorefrontSettings
  onboardingComplete: boolean
  createdAt: string
  updatedAt: string
}

export interface CatalogItem {
  id: string
  bakeryId: string
  name: string
  priceCents: number
  costCents: number | null
  photoUrl: string
  photoId: string
  dailyCapacity: number
  leadTimeHours: number
  description: string
  category: string
  occasion: string
  priceNote: string
  noticeLabel: string
  fulfillment: ItemFulfillment
  listedOnShop: boolean
  ctaLabel: string
  createdAt: string
  updatedAt: string
}

export interface ShopRequestItem {
  catalogItemId: string
  name: string
  quantity: number
  unitPriceCents: number
}

export interface ShopRequest {
  id: string
  bakeryId: string
  customerName: string
  email: string
  phone: string
  fulfillment: FulfillmentType
  preferredDate: string
  notes: string
  items: ShopRequestItem[]
  estimatedSubtotalCents: number
  estimatedDeliveryFeeCents: number
  status: RequestStatus
  createdAt: string
  updatedAt: string
}

export interface CatalogPhoto {
  id: string
  bakeryId: string
  contentType: string
  byteSize: number
  createdAt: string
}

export interface SalesRow {
  id: string
  bakeryId: string
  itemName: string
  quantity: number
  revenueCents: number
  soldOn: string
  importedAt: string
}

export interface WorkspaceUsage {
  catalogItems: number
  campaignDrafts: number
  salesRows: number
  photoCount: number
  photoBytes: number
  estimatedStoredBytes: number
  costNote: string
}

export interface Membership {
  id: string
  bakeryId: string
  userId: string
  role: MembershipRole
  createdAt: string
}

export interface Location {
  id: string
  bakeryId: string
  name: string
  city: string
  region: string
  createdAt: string
  updatedAt: string
}

export interface Campaign {
  id: string
  bakeryId: string
  title: string
  detail: string
  status: CampaignStatus
  createdBy: string
  createdAt: string
  updatedAt: string
}

export interface WorkspaceActor {
  userId: string
  email: string
  name: string
}

export interface WorkspaceSnapshot {
  bakery: Bakery
  membership: Membership
  locations: Location[]
  campaigns: Campaign[]
  catalog: CatalogItem[]
  sales: SalesRow[]
  photos: CatalogPhoto[]
  requests: ShopRequest[]
  invoices: Invoice[]
  ingredients: Ingredient[]
  recipes: Recipe[]
  inventoryEvents: InventoryEvent[]
  usage: WorkspaceUsage
  recommendations: LocalRecommendations
}

export interface LocalItemRecommendation {
  catalogItemId: string | null
  name: string
  salesQuantity: number
  salesRevenueCents: number
  salesRows: number
  averageSalePriceCents: number | null
  catalogPriceCents: number | null
  costCents: number | null
  unitMarginCents: number | null
  marginStatus: 'ok' | 'unavailable'
  marginNote: string
  leadTimeHours: number | null
  postingWindow: string
  sampleNote: string
}

export interface LocalRecommendations {
  generatedForDate: string
  timezone: string
  lastSevenDaysQuantity: number
  lastSevenDaysRevenueCents: number
  weeklyOrderGoal: number
  weeklyRevenueGoalCents: number
  goalNote: string
  items: LocalItemRecommendation[]
  unavailable: string[]
}

export interface PublicCatalogItem {
  id: string
  name: string
  priceCents: number
  photoUrl: string
  photoId: string
  leadTimeHours: number
  description: string
  category: string
  occasion: string
  priceNote: string
  noticeLabel: string
  fulfillment: ItemFulfillment
  ctaLabel: string
}

export interface PublicBakerySite {
  bakery: {
    name: string
    timezone: string
    branding: BakeryBranding
    hours: BakeryHours[]
    locations: Array<{ name: string; city: string; region: string }>
    storefront: StorefrontSettings
  }
  catalog: PublicCatalogItem[]
  shopOpen: boolean
}

export interface WebsiteMenuCue {
  name: string
  priceCents: number | null
  description: string
}

export interface WebsiteImportPreview {
  sourceUrl: string
  name: string
  intro: string
  hoursNotes: string[]
  locations: Array<{ name: string; city: string; region: string }>
  menuCues: WebsiteMenuCue[]
  photoUrls: string[]
  notes: string[]
}

export interface WebsiteImportInput {
  url: string
  html: string
}

export interface BakerySiteInput {
  siteEnabled: boolean
  about: string
}

export interface PublicStorefront {
  bakery: {
    name: string
    timezone: string
    branding: BakeryBranding
    hours: BakeryHours[]
    locations: Array<{ name: string; city: string; region: string }>
    storefront: StorefrontSettings
  }
  catalog: PublicCatalogItem[]
}

export interface PublicShopRequestReceipt {
  id: string
  customerName: string
  fulfillment: FulfillmentType
  preferredDate: string
  items: ShopRequestItem[]
  estimatedSubtotalCents: number
  estimatedDeliveryFeeCents: number
  status: RequestStatus
}

export interface OnboardingInput {
  name: string
  timezone: string
  tone: BakeryTone
  branding: BakeryBranding
  hours: BakeryHours[]
  locations: Array<{ name: string; city: string; region: string }>
  goals: BakeryGoals
  voiceSample: string
  defaultLeadTimeHours: number
}

export interface CatalogItemInput {
  name: string
  priceCents: number
  costCents?: number | null
  photoUrl: string
  photoId: string
  dailyCapacity: number
  leadTimeHours: number
  description?: string
  category?: string
  occasion?: string
  priceNote?: string
  noticeLabel?: string
  fulfillment?: ItemFulfillment
  listedOnShop?: boolean
  ctaLabel?: string
}

export interface StorefrontInput {
  enabled: boolean
  headline: string
  intro: string
  banner: string
  earliestRequestDate: string
  pickupNote: string
  deliveryNote: string
  deliveryFeeCents: number
  freeDeliveryOverCents: number
  depositPercent: number
  replyNote: string
}

export interface ShopRequestInput {
  customerName: string
  email: string
  phone: string
  fulfillment: FulfillmentType
  preferredDate: string
  notes: string
  items: Array<{ catalogItemId: string; quantity: number }>
}

export interface CatalogPhotoUpload {
  contentType: string
  bytes: Uint8Array
}

export interface CampaignDraftInput {
  title: string
  detail: string
}

export interface MarketingDraftInput {
  catalogItemId: string
  ownerNote: string
}

export interface MarketingChannelDraft {
  channel: 'facebook' | 'instagram' | 'email'
  subject: string
  body: string
  characterCap: number
  truncated: boolean
}

export interface GeneratedCampaignDraft {
  campaign: Campaign
  channels: MarketingChannelDraft[]
  photoReady: boolean
  photoNote: string
  costNote: string
  planningNote: string
}

export interface ProductionListItem {
  catalogItemId: string
  name: string
  quantity: number
}

export interface ProductionListOrder {
  id: string
  customerName: string
  fulfillment: FulfillmentType
  status: RequestStatus
  notes: string
  items: ShopRequestItem[]
}

export interface ProductionIngredientNeed {
  ingredientId: string
  name: string
  unit: IngredientUnit
  quantityNeeded: number
  onHandQuantity: number
  shortfall: number
}

export interface ProductionList {
  date: string
  timezone: string
  bakeryName: string
  items: ProductionListItem[]
  orders: ProductionListOrder[]
  ingredients: ProductionIngredientNeed[]
  missingRecipes: string[]
}

export interface Invoice {
  id: string
  bakeryId: string
  requestId: string
  customerName: string
  items: ShopRequestItem[]
  subtotalCents: number
  deliveryFeeCents: number
  totalCents: number
  depositPercent: number
  depositDueCents: number
  depositRecordedCents: number
  balanceDueCents: number
  status: InvoiceStatus
  note: string
  createdAt: string
  updatedAt: string
}

export interface Ingredient {
  id: string
  bakeryId: string
  name: string
  unit: IngredientUnit
  onHandQuantity: number
  costPerUnitCents: number | null
  createdAt: string
  updatedAt: string
}

export interface IngredientInput {
  name: string
  unit: IngredientUnit
  onHandQuantity: number
  costPerUnitCents?: number | null
}

export interface RecipeIngredient {
  ingredientId: string
  name: string
  quantity: number
  unit: IngredientUnit
}

export interface Recipe {
  id: string
  bakeryId: string
  catalogItemId: string
  catalogItemName: string
  yieldQuantity: number
  ingredients: RecipeIngredient[]
  notes: string
  createdAt: string
  updatedAt: string
}

export interface RecipeInput {
  catalogItemId: string
  yieldQuantity: number
  notes: string
  ingredients: Array<{ ingredientId: string; quantity: number }>
}

export interface InventoryEvent {
  id: string
  bakeryId: string
  ingredientId: string
  ingredientName: string
  kind: InventoryEventKind
  quantity: number
  costCents: number | null
  occurredOn: string
  note: string
  createdAt: string
}

export interface InventoryEventInput {
  ingredientId: string
  kind: InventoryEventKind
  quantity: number
  costCents: number | null
  occurredOn: string
  note: string
}
