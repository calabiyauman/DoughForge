export const MEMBERSHIP_ROLES = ['owner', 'manager', 'employee'] as const
export type MembershipRole = (typeof MEMBERSHIP_ROLES)[number]

export const BAKERY_TONES = ['Warm', 'Direct', 'Playful'] as const
export type BakeryTone = (typeof BAKERY_TONES)[number]

export const CAMPAIGN_STATUSES = ['draft', 'approved'] as const
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number]

export const CAMPAIGN_CHANNELS = ['facebook', 'instagram', 'email'] as const
export type CampaignChannel = (typeof CAMPAIGN_CHANNELS)[number]

export const BATCH_PICKS = ['undecided', 'a', 'b'] as const
export type BatchPick = (typeof BATCH_PICKS)[number]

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

export type CatalogPricing = 'fixed' | 'starting_at'

export const REQUEST_STATUSES = ['waitlisted', 'requested', 'confirmed', 'ready', 'completed', 'declined'] as const
export type RequestStatus = (typeof REQUEST_STATUSES)[number]

export const INVOICE_STATUSES = ['open', 'deposit_recorded', 'recorded_paid', 'void'] as const
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number]

export const INGREDIENT_UNITS = ['g', 'kg', 'oz', 'lb', 'ml', 'l', 'each', 'cup', 'tbsp', 'tsp'] as const
export type IngredientUnit = (typeof INGREDIENT_UNITS)[number]

// count_*: an ingredient edit set a different stock amount. quantity is the difference.
export const INVENTORY_EVENT_KINDS = ['purchase', 'waste', 'count_increase', 'count_decrease'] as const
export type InventoryEventKind = (typeof INVENTORY_EVENT_KINDS)[number]

export const ANALYTICS_EVENT_NAMES = [
  'page_view',
  'signup',
  'onboarding_complete',
  'campaign_draft_saved',
  'order_started',
  'order_completed',
  'early_access_requested',
] as const
export type AnalyticsEventName = (typeof ANALYTICS_EVENT_NAMES)[number]

export const ANALYTICS_SURFACES = ['doughforge', 'shop', 'site', 'workspace'] as const
export type AnalyticsSurface = (typeof ANALYTICS_SURFACES)[number]

export const MARKETING_CONSENT_VALUES = ['denied', 'granted'] as const
export type MarketingConsent = (typeof MARKETING_CONSENT_VALUES)[number]

export const AD_SPEND_PLATFORMS = ['meta', 'google', 'other'] as const
export type AdSpendPlatform = (typeof AD_SPEND_PLATFORMS)[number]

export const AI_CONTEXT_PROVIDERS = ['chatgpt', 'claude', 'gemini', 'other'] as const
export type AiContextProvider = (typeof AI_CONTEXT_PROVIDERS)[number]
export const AI_CONTEXT_CUE_KINDS = ['catalog', 'ingredient', 'hours', 'location', 'note'] as const
export type AiContextCueKind = (typeof AI_CONTEXT_CUE_KINDS)[number]

export interface AiContextConversationSummary {
  id: string
  title: string
  excerpt: string
  messageCount: number
}

export interface AiContextCue {
  kind: AiContextCueKind
  name: string
  detail: string
  priceCents: number | null
}

export interface AiContextPreview {
  provider: AiContextProvider
  conversationCount: number
  messageCount: number
  conversations: AiContextConversationSummary[]
  cues: AiContextCue[]
  notes: string[]
}

export interface AiContextImportRecord {
  id: string
  bakeryId: string
  provider: AiContextProvider
  conversationCount: number
  messageCount: number
  conversations: AiContextConversationSummary[]
  cues: AiContextCue[]
  notes: string[]
  importedAt: string
}

export interface AiContextPack {
  imports: AiContextImportRecord[]
  conversationCount: number
  cueCount: number
  note: string
}

export interface AiContextImportInput {
  provider: AiContextProvider | 'auto'
  filename: string
  text: string
  bytes: Uint8Array | null
}

export const LOCAL_REPORT_AD_SPEND_STATUSES = ['ok', 'unavailable'] as const
export type LocalReportAdSpendStatus = (typeof LOCAL_REPORT_AD_SPEND_STATUSES)[number]

export interface BakeryAdsSettings {
  metaPixelId: string
  googleAdsId: string
  googleConversionLabel: string
}

export interface PublicBakeryAdsTags {
  metaPixelId: string
  googleAdsId: string
  googleConversionLabel: string
}

export interface AdSpendRecord {
  id: string
  bakeryId: string
  amountCents: number
  spentOn: string
  platform: AdSpendPlatform
  note: string
  createdAt: string
}

export interface AdSpendInput {
  amountCents: number
  spentOn: string
  platform: AdSpendPlatform
  note: string
}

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
  shopAvailableFrom: string
  shopAvailableUntil: string
  siteAvailableFrom: string
  siteAvailableUntil: string
  seasonalStartsOn: string
  seasonalEndsOn: string
  seasonalHeadline: string
  // Optional pickup window labels for each public location. The bakery confirms the request.
  pickupWindows?: Record<string, string[]>
  dailyItemLimits?: Record<string, number>
  showRemaining?: boolean
  autoConfirmFixed?: boolean
  pickupReminders?: boolean
}

// Handles only, without "@" or "$". Empty means not offered.
export interface BakeryPaymentHandles {
  venmo: string
  cashApp: string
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
  ads?: BakeryAdsSettings
  // The one picture or logo shown beside the name. It's kept with the photos. Empty or missing means none.
  logoId?: string
  // Where customers may pay the bakery outside DoughForge. Missing means nowhere.
  payments?: BakeryPaymentHandles
  // The chat button on the public shop and site. Missing means on.
  chatButton?: boolean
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
  locationCapacities: Record<string, number>
  leadTimeHours: number
  description: string
  category: string
  occasion: string
  priceNote: string
  noticeLabel: string
  fulfillment: ItemFulfillment
  listedOnShop: boolean
  seasonal: boolean
  ctaLabel: string
  pricingType?: CatalogPricing
  availableWeekdays?: Weekday[]
  availableFrom?: string
  availableUntil?: string
  orderBy?: string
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
  pickupWindow?: string
  locationId: string
  locationName: string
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
  // What the photo shows. Missing on photos added before December 27, 2026.
  caption?: string
  // Who added it. Missing on photos added before this was recorded, so only owners and managers can change those.
  addedBy?: string
  createdAt: string
}

export interface SalesRow {
  id: string
  bakeryId: string
  itemName: string
  quantity: number
  revenueCents: number
  soldOn: string
  // Set only when the source file covered several days. soldOn is then the last day.
  periodStart?: string
  // Bakery-scoped hash of the imported file's sales. Missing on rows imported before previews existed.
  importKey?: string
  // Set on rows from a connected account. File imports leave it out.
  origin?: 'square'
  // Missing on rows saved before December 27, 2026, until someone sets it.
  locationId?: string
  importedAt: string
}

export const SALES_PERIODS = ['7-days', '30-days', 'all'] as const
export type SalesPeriodChoice = (typeof SALES_PERIODS)[number]

export const SALES_LINE_KINDS = ['product', 'other', 'custom'] as const
// product: in the catalog. other: a name that isn't in the catalog. custom: money taken without choosing an item.
export type SalesLineKind = (typeof SALES_LINE_KINDS)[number]

export interface SalesLine {
  kind: SalesLineKind
  catalogItemId: string | null
  name: string
  quantity: number
  revenueCents: number
  rows: number
  // What each one sold for in this period. Null when nothing was sold, or refunds outweigh sales.
  averagePriceCents: number | null
  // The product's price and cost today.
  priceCents: number | null
  costCents: number | null
}

export interface SalesSummary {
  // Both empty when all recorded sales were asked for and there are none.
  startDate: string
  endDate: string
  quantity: number
  revenueCents: number
  rows: number
  // Always adds up to the totals above.
  lines: SalesLine[]
  // Imported totals that cover more days than this period, so none of it is counted above.
  leftOut: { rows: number; quantity: number; revenueCents: number; from: string; to: string } | null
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

export interface EventPreferences {
  zip: string
  miles: number
  stretch: number | null
  enabled: boolean
}

export interface Location {
  id: string
  bakeryId: string
  name: string
  city: string
  region: string
  events?: EventPreferences
  createdAt: string
  updatedAt: string
}

export interface CampaignPost {
  // Email only.
  subject: string
  body: string
}

export interface CampaignPlan {
  // YYYY-MM-DD, or '' when no day is chosen.
  plannedOn: string
  plannedTime: string
  photoId: string
  channels: CampaignChannel[]
  posts: Partial<Record<CampaignChannel, CampaignPost>>
  price: string
  pickup: string
  link: string
  topic: string
}

// Campaigns saved before December 27, 2026 have none of the plan. Read it with planOf().
export interface Campaign extends Partial<CampaignPlan> {
  id: string
  bakeryId: string
  title: string
  detail: string
  status: CampaignStatus
  createdBy: string
  createdAt: string
  updatedAt: string
}

export interface BatchTest {
  price: number | null
  a: { change: string; cost: number | null; made: number | null }
  b: { change: string; cost: number | null; made: number | null }
  notes: string
  pick: BatchPick
}

export interface IdeaInput {
  name: string
  topic: string
  url: string
  notes: string
  date: string
  test: BatchTest | null
}

export interface Idea extends IdeaInput {
  id: string
  bakeryId: string
  createdBy: string
  createdAt: string
  updatedAt: string
}

// One per reminder. It stays quiet until this day.
export interface ReminderAnswer {
  id: string
  bakeryId: string
  key: string
  until: string
  answeredAt: string
}

// days: null turns the reminder off, and 0 turns it back on.
export interface ReminderAnswerInput {
  key: string
  days: number | null
}

export interface WorkspaceActor {
  userId: string
  email: string
  name: string
}

export const MONITORING_CHECK_STATUSES = ['ok', 'attention', 'unavailable', 'disabled'] as const
export type MonitoringCheckStatus = (typeof MONITORING_CHECK_STATUSES)[number]

export const MONITORING_CHECK_IDS = [
  'workspace-configured',
  'mongo-reachable',
  'kill-switch',
  'public-shop',
  'public-site',
  'analytics-intake',
  'backup-export',
  'restore',
  'retention',
] as const
export type MonitoringCheckId = (typeof MONITORING_CHECK_IDS)[number]

export interface BakerySupportCheck {
  id: MonitoringCheckId
  label: string
  status: MonitoringCheckStatus
  detail: string
}

export interface BakerySupportCounts {
  catalogItems: number
  campaignDrafts: number
  salesRows: number
  photoCount: number
  requests: number
  waitlists: number
}

export interface BakerySupportView {
  bakeryName: string
  slug: string
  role: MembershipRole
  counts: BakerySupportCounts
  checks: BakerySupportCheck[]
  note: string
}

export interface WorkspaceSnapshot {
  bakery: Bakery
  membership: Membership
  locations: Location[]
  campaigns: Campaign[]
  ideas: Idea[]
  reminderAnswers: ReminderAnswer[]
  catalog: CatalogItem[]
  sales: SalesRow[]
  photos: CatalogPhoto[]
  requests: ShopRequest[]
  invoices: Invoice[]
  ingredients: Ingredient[]
  recipes: Recipe[]
  inventoryEvents: InventoryEvent[]
  adSpend: AdSpendRecord[]
  aiContext: AiContextPack
  usage: WorkspaceUsage
  recommendations: LocalRecommendations
  report: LocalBakeryReport
}

export interface LocalItemRecommendation {
  catalogItemId: string | null
  name: string
  // Same dates as the totals in LocalRecommendations.
  salesQuantity: number
  salesRevenueCents: number
  leadTimeHours: number | null
  postingWindow: string
}

export interface LocalRecommendations {
  generatedForDate: string
  timezone: string
  // The last 7 days, for every location. items covers the same dates.
  sales: SalesSummary
  weeklyOrderGoal: number
  weeklyRevenueGoalCents: number
  goalNotes: string[]
  items: LocalItemRecommendation[]
  unavailable: string[]
}

export const LOCAL_REPORT_CONTRIBUTION_STATUSES = ['ok', 'partial', 'unavailable'] as const
export type LocalReportContributionStatus = (typeof LOCAL_REPORT_CONTRIBUTION_STATUSES)[number]

export const LOCAL_REPORT_PROFIT_SOURCES = ['completed_request', 'imported_sale'] as const
export type LocalReportProfitSource = (typeof LOCAL_REPORT_PROFIT_SOURCES)[number]

export interface LocalReportProfitLine {
  source: LocalReportProfitSource
  name: string
  quantity: number
  revenueCents: number
  costCents: number | null
  contributionCents: number | null
  contributionStatus: 'ok' | 'unavailable'
  contributionNote: string
}

export interface LocalReportRepeatCustomer {
  email: string
  customerNames: string[]
  orderCount: number
}

export interface DateSpan {
  from: string
  to: string
}

// Everything recorded so far. Each part says which dates it covers.
export interface LocalBakeryReport {
  generatedForDate: string
  timezone: string
  // First and last day with a record. Null when there are none.
  covers: {
    importedSales: DateSpan | null
    completedOrders: DateSpan | null
    adSpend: DateSpan | null
  }
  profit: {
    // Sales with no product cost saved, so they are left out of the contribution figures.
    uncostedRevenueCents: number
    completedRequestItemRevenueCents: number
    completedRequestDeliveryFeeCents: number
    importedSalesRevenueCents: number
    itemRevenueCents: number
    contributionCents: number | null
    knownContributionCents: number | null
    contributionStatus: LocalReportContributionStatus
    contributionNote: string
    lines: LocalReportProfitLine[]
  }
  adSpend: {
    status: LocalReportAdSpendStatus
    cents: number
    recordCount: number
    note: string
  }
  repeatSales: {
    repeatCustomerCount: number
    repeatOrderCount: number
    customers: LocalReportRepeatCustomer[]
    importedSalesNote: string
  }
  lostOrders: {
    declinedCount: number
    waitlistedNeverConfirmedCount: number
    capacityRejectedCount: number
    lostOrderCount: number
    note: string
  }
  hoursSaved: {
    campaignDraftsSaved: number
    productionListDates: number
    completedOrders: number
    estimatedHoursSaved: number
    formula: string
    note: string
  }
  unavailable: string[]
}

export interface PublicLocation {
  id: string
  name: string
  city: string
  region: string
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
  pricingType?: CatalogPricing
  availableWeekdays?: Weekday[]
  availableFrom?: string
  availableUntil?: string
  orderBy?: string
}

export interface PublicBakerySite {
  bakery: {
    name: string
    timezone: string
    branding: BakeryBranding
    hours: BakeryHours[]
    locations: Array<{ name: string; city: string; region: string }>
    logoId?: string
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
  siteAvailableFrom?: string
  siteAvailableUntil?: string
}

export interface PublicStorefront {
  bakery: {
    name: string
    timezone: string
    branding: BakeryBranding
    hours: BakeryHours[]
    locations: PublicLocation[]
    logoId?: string
    storefront: StorefrontSettings
  }
  catalog: PublicCatalogItem[]
}

export interface PublicShopRequestReceipt {
  id: string
  customerName: string
  fulfillment: FulfillmentType
  preferredDate: string
  pickupWindow?: string
  locationName: string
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
  locations: Array<{ id?: string; name: string; city: string; region: string; events?: EventPreferences }>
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
  locationCapacities?: Record<string, number>
  leadTimeHours: number
  description?: string
  category?: string
  occasion?: string
  priceNote?: string
  noticeLabel?: string
  fulfillment?: ItemFulfillment
  listedOnShop?: boolean
  seasonal?: boolean
  ctaLabel?: string
  pricingType?: CatalogPricing
  availableWeekdays?: Weekday[]
  availableFrom?: string
  availableUntil?: string
  orderBy?: string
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
  shopAvailableFrom?: string
  shopAvailableUntil?: string
  seasonalStartsOn?: string
  seasonalEndsOn?: string
  seasonalHeadline?: string
  pickupWindows?: Record<string, string[]>
  dailyItemLimits?: Record<string, number>
  showRemaining?: boolean
  autoConfirmFixed?: boolean
  pickupReminders?: boolean
}

export interface ShopRequestInput {
  customerName: string
  email: string
  phone: string
  fulfillment: FulfillmentType
  preferredDate: string
  pickupWindow?: string
  allowWaitlist?: boolean
  locationId: string
  notes: string
  items: Array<{ catalogItemId: string; quantity: number; expectedUnitPriceCents?: number }>
}

export interface CatalogPhotoUpload {
  caption?: string
  contentType: string
  bytes: Uint8Array
}

export interface CampaignDraftInput extends Partial<CampaignPlan> {
  title: string
  detail: string
}

export interface MarketingDraftInput {
  catalogItemId: string
  ownerNote: string
}

export interface MarketingChannelDraft {
  channel: CampaignChannel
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
  locationId: string
  locationName: string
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
  locationId: string
  locationName: string
  items: ProductionListItem[]
  orders: ProductionListOrder[]
  ingredients: ProductionIngredientNeed[]
  missingRecipes: string[]
}

export interface LocationCapacityRow {
  catalogItemId: string
  name: string
  dailyCapacity: number
  locations: Array<{ locationId: string; name: string; dailyCapacity: number }>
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

export type VisitDevice = 'phone' | 'tablet' | 'desktop' | 'unknown'

// Where a page view came from. Never an address, a full link or anything about the person.
export interface AnalyticsVisit {
  // A website name, or 'direct', 'internal' or 'other'.
  referrer: string
  device: VisitDevice
  source?: string
  medium?: string
  campaign?: string
}

export interface AnalyticsEvent {
  id: string
  bakeryId: string | null
  name: AnalyticsEventName
  path: string
  surface: AnalyticsSurface
  createdAt: string
  // Page views only. Views saved before December 27, 2026 don't have it.
  visit?: AnalyticsVisit
}

export interface AnalyticsEventInput {
  name: AnalyticsEventName
  path: string
  surface: AnalyticsSurface
  slug: string
  visit?: AnalyticsVisit
}

export interface BakeryAnalyticsEventView {
  name: AnalyticsEventName
  path: string
  surface: AnalyticsSurface
  createdAt: string
}

export interface BakeryAnalyticsSummary {
  counts: Record<AnalyticsEventName, number>
  recent: BakeryAnalyticsEventView[]
}

export interface BakeryPrivacyDeposit {
  invoiceId: string
  requestId: string
  customerName: string
  depositPercent: number
  depositDueCents: number
  depositRecordedCents: number
  balanceDueCents: number
  status: InvoiceStatus
  updatedAt: string
}

export interface BakeryPrivacyExport {
  exportedAt: string
  retentionDays: number
  bakery: Bakery
  membership: Membership
  memberships: Membership[]
  locations: Location[]
  campaigns: Campaign[]
  ideas: Idea[]
  reminderAnswers: ReminderAnswer[]
  catalog: CatalogItem[]
  photos: CatalogPhoto[]
  sales: SalesRow[]
  requests: ShopRequest[]
  waitlists: ShopRequest[]
  invoices: Invoice[]
  deposits: BakeryPrivacyDeposit[]
  ingredients: Ingredient[]
  recipes: Recipe[]
  inventoryEvents: InventoryEvent[]
  siteSettings: StorefrontSettings
  ads: BakeryAdsSettings
  adSpend: AdSpendRecord[]
  aiContext: AiContextPack
  analytics: {
    summary: BakeryAnalyticsSummary
    events: BakeryAnalyticsEventView[]
  }
  usage: WorkspaceUsage
  recommendations: LocalRecommendations
  report: LocalBakeryReport
}

export interface BakeryDeletionInput {
  confirm: string
}

export interface BakeryDeletionResult {
  deleted: true
  bakeryId: string
  membershipsRemoved: number
  accountsKept: true
  // Connected services that did not confirm our access has ended.
  accessNotEnded: string[]
}

export interface BakeryRestoreInput {
  confirm: string
  dryRun: boolean
  export: unknown
}

export interface BakeryRestoreCounts {
  memberships: number
  locations: number
  campaigns: number
  ideas: number
  reminderAnswers: number
  catalog: number
  photos: number
  sales: number
  requests: number
  invoices: number
  ingredients: number
  recipes: number
  inventoryEvents: number
  adSpend: number
  aiContextImports: number
  analyticsEvents: number
}

export interface BakeryRestorePreview {
  dryRun: boolean
  bakeryId: string
  slug: string
  bakeryName: string
  secretsIgnored: string[]
  photosKept: number
  photosSkippedWithoutBytes: number
  counts: BakeryRestoreCounts
}

export interface BakeryRestoreResult {
  accessNotEnded: string[]
  restored: true
  bakeryId: string
  slug: string
  preview: BakeryRestorePreview
}

export interface BakeryTenantRestoreSnapshot {
  bakery: Bakery
  memberships: Membership[]
  locations: Location[]
  campaigns: Campaign[]
  ideas: Idea[]
  reminderAnswers: ReminderAnswer[]
  catalog: CatalogItem[]
  photos: CatalogPhoto[]
  sales: SalesRow[]
  requests: ShopRequest[]
  invoices: Invoice[]
  ingredients: Ingredient[]
  recipes: Recipe[]
  inventoryEvents: InventoryEvent[]
  adSpend: AdSpendRecord[]
  aiContextImports: AiContextImportRecord[]
  analyticsEvents: AnalyticsEvent[]
}
