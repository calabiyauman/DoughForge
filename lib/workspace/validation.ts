import {
  AD_SPEND_PLATFORMS,
  ANALYTICS_EVENT_NAMES,
  ANALYTICS_SURFACES,
  BAKERY_TONES,
  FULFILLMENT_TYPES,
  INGREDIENT_UNITS,
  INVENTORY_EVENT_KINDS,
  ITEM_FULFILLMENT,
  REQUEST_STATUSES,
  WEEKDAYS,
  type AdSpendInput,
  type AdSpendPlatform,
  type AnalyticsEventInput,
  type AnalyticsEventName,
  type AnalyticsSurface,
  type BakeryAdsSettings,
  type BakeryHours,
  type BakeryTone,
  type CampaignDraftInput,
  type CatalogItemInput,
  type CatalogPhotoUpload,
  type FulfillmentType,
  type IngredientInput,
  type IngredientUnit,
  type InventoryEventInput,
  type InventoryEventKind,
  type ItemFulfillment,
  type OnboardingInput,
  type RecipeInput,
  type RequestStatus,
  type SalesRow,
  type BakeryDeletionInput,
  type BakerySiteInput,
  type ShopRequestInput,
  type StorefrontInput,
  type WebsiteImportInput,
  type Weekday,
} from '@/lib/workspace/types'
import {
  AI_CONTEXT_PROVIDERS,
  type AiContextImportInput,
  type AiContextProvider,
} from '@/lib/workspace/types'
import { parsePublicWebsiteUrl } from '@/lib/workspace/websiteImport'
import { completeCatalogInput, DEFAULT_BAKERY_GOALS } from '@/lib/workspace/profile'
import { WorkspaceValidationError } from '@/lib/workspace/errors'

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/
const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/
const TIMEZONE_PATTERN = /^[A-Za-z0-9_+\-/]+$/

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new WorkspaceValidationError(['Expected a JSON object.'])
  }
  return value as Record<string, unknown>
}

function readString(record: Record<string, unknown>, key: string, issues: string[], max: number): string {
  const value = record[key]
  if (typeof value !== 'string') {
    issues.push(`${key} must be a string.`)
    return ''
  }
  const trimmed = value.trim()
  if (!trimmed) {
    issues.push(`${key} is required.`)
  } else if (trimmed.length > max) {
    issues.push(`${key} must be ${max} characters or fewer.`)
  }
  return trimmed
}

function isWeekday(value: string): value is Weekday {
  return (WEEKDAYS as readonly string[]).includes(value)
}

export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function isTone(value: string): value is BakeryTone {
  return (BAKERY_TONES as readonly string[]).includes(value)
}

export function defaultHours(): BakeryHours[] {
  return WEEKDAYS.map((day) => ({
    day,
    closed: day === 'sunday',
    open: '07:00',
    close: '15:00',
  }))
}

export function parseOnboardingInput(value: unknown): OnboardingInput {
  const record = asRecord(value)
  const issues: string[] = []
  const name = readString(record, 'name', issues, 80)
  const timezone = readString(record, 'timezone', issues, 64)
  if (timezone && !TIMEZONE_PATTERN.test(timezone)) {
    issues.push('timezone must be an IANA-style name such as America/New_York.')
  }

  const toneValue = typeof record.tone === 'string' ? record.tone.trim() : ''
  if (!isTone(toneValue)) {
    issues.push('tone must be Warm, Direct, or Playful.')
  }

  const brandingRecord = record.branding && typeof record.branding === 'object' && !Array.isArray(record.branding)
    ? (record.branding as Record<string, unknown>)
    : null
  const primaryColor = brandingRecord && typeof brandingRecord.primaryColor === 'string'
    ? brandingRecord.primaryColor.trim()
    : ''
  if (!COLOR_PATTERN.test(primaryColor)) {
    issues.push('branding.primaryColor must be a hex color such as #354edb.')
  }

  const hours = parseHours(record.hours, issues)
  const locations = parseLocations(record.locations, issues)
  const goals = parseGoals(record.goals, issues)
  const voiceSample = typeof record.voiceSample === 'string' ? record.voiceSample.trim() : ''
  if (voiceSample.length > 500) {
    issues.push('voiceSample must be 500 characters or fewer.')
  }
  const defaultLeadTimeHours = parseNonNegativeInt(record.defaultLeadTimeHours, 24, 168, 'defaultLeadTimeHours', issues)

  if (issues.length > 0) {
    throw new WorkspaceValidationError(issues)
  }

  return {
    name,
    timezone,
    tone: toneValue as BakeryTone,
    branding: { primaryColor },
    hours,
    locations,
    goals,
    voiceSample,
    defaultLeadTimeHours,
  }
}

function parseGoals(value: unknown, issues: string[]) {
  if (value == null) return { ...DEFAULT_BAKERY_GOALS }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    issues.push('goals must be an object.')
    return { ...DEFAULT_BAKERY_GOALS }
  }
  const record = value as Record<string, unknown>
  return {
    weeklyOrders: parseNonNegativeInt(record.weeklyOrders, DEFAULT_BAKERY_GOALS.weeklyOrders, 10000, 'goals.weeklyOrders', issues),
    weeklyRevenueCents: parseNonNegativeInt(record.weeklyRevenueCents, DEFAULT_BAKERY_GOALS.weeklyRevenueCents, 10_000_000, 'goals.weeklyRevenueCents', issues),
  }
}

function parseNonNegativeInt(value: unknown, fallback: number, max: number, label: string, issues: string[]): number {
  if (value == null || value === '') return fallback
  const numeric = typeof value === 'number' ? value : Number(value)
  if (!Number.isInteger(numeric) || numeric < 0 || numeric > max) {
    issues.push(`${label} must be an integer between 0 and ${max}.`)
    return fallback
  }
  return numeric
}

export function parseCatalogItemInput(value: unknown): CatalogItemInput {
  const record = asRecord(value)
  const issues: string[] = []
  const name = readString(record, 'name', issues, 80)
  const priceCents = parseNonNegativeInt(record.priceCents, -1, 1_000_000, 'priceCents', issues)
  if (priceCents < 0) {
    issues.push('priceCents is required.')
  }
  let costCents: number | null | undefined
  if (record.costCents === undefined) {
    costCents = undefined
  } else if (record.costCents === null || record.costCents === '') {
    costCents = null
  } else {
    costCents = parseNonNegativeInt(record.costCents, -1, 1_000_000, 'costCents', issues)
    if (costCents < 0) {
      issues.push('costCents must be an integer between 0 and 1000000.')
      costCents = null
    }
  }
  const photoUrl = typeof record.photoUrl === 'string' ? record.photoUrl.trim() : ''
  if (photoUrl && !/^https:\/\/[^\s]+$/i.test(photoUrl)) {
    issues.push('photoUrl must be an https URL.')
  }
  const photoId = typeof record.photoId === 'string' ? record.photoId.trim() : ''
  if (photoId.length > 80) {
    issues.push('photoId must be 80 characters or fewer.')
  }
  const dailyCapacity = parseNonNegativeInt(record.dailyCapacity, 0, 10000, 'dailyCapacity', issues)
  const locationCapacities = parseLocationCapacities(record.locationCapacities, issues)
  const leadTimeHours = parseNonNegativeInt(record.leadTimeHours, 24, 168, 'leadTimeHours', issues)
  const description = typeof record.description === 'string' ? record.description.trim() : ''
  if (description.length > 500) issues.push('description must be 500 characters or fewer.')
  const category = typeof record.category === 'string' ? record.category.trim() : ''
  const occasion = typeof record.occasion === 'string' ? record.occasion.trim() : ''
  const priceNote = typeof record.priceNote === 'string' ? record.priceNote.trim() : ''
  const noticeLabel = typeof record.noticeLabel === 'string' ? record.noticeLabel.trim() : ''
  const ctaLabel = typeof record.ctaLabel === 'string' ? record.ctaLabel.trim() : ''
  const fulfillmentValue = typeof record.fulfillment === 'string' ? record.fulfillment : 'both'
  if (!(ITEM_FULFILLMENT as readonly string[]).includes(fulfillmentValue)) {
    issues.push('fulfillment must be pickup, local_delivery, or both.')
  }
  const listedOnShop = record.listedOnShop !== false
  const seasonal = record.seasonal === true
  if (issues.length > 0) {
    throw new WorkspaceValidationError(issues)
  }
  return {
    ...completeCatalogInput({
      name,
      priceCents,
      photoUrl,
      photoId,
      dailyCapacity,
      locationCapacities,
      leadTimeHours,
      description,
      category,
      occasion,
      priceNote,
      noticeLabel,
      fulfillment: fulfillmentValue as ItemFulfillment,
      listedOnShop,
      seasonal,
      ctaLabel,
    }),
    costCents,
  }
}

function parseOptionalCalendarDate(record: Record<string, unknown>, key: string, issues: string[]): string | undefined {
  if (!(key in record) || record[key] == null) return undefined
  if (typeof record[key] !== 'string') {
    issues.push(`${key} must be a string.`)
    return ''
  }
  const value = record[key].trim()
  if (value && !isCalendarDate(value)) {
    issues.push(`${key} must be a real calendar date in YYYY-MM-DD.`)
  }
  return value
}

function assertDateOrder(start: string | undefined, end: string | undefined, startKey: string, endKey: string, issues: string[]) {
  if (start && end && start > end) {
    issues.push(`${startKey} must be on or before ${endKey}.`)
  }
}

export function parseStorefrontInput(value: unknown): StorefrontInput {
  const record = asRecord(value)
  const issues: string[] = []
  const headline = readString(record, 'headline', issues, 120)
  const intro = typeof record.intro === 'string' ? record.intro.trim() : ''
  const banner = typeof record.banner === 'string' ? record.banner.trim() : ''
  const pickupNote = typeof record.pickupNote === 'string' ? record.pickupNote.trim() : ''
  const deliveryNote = typeof record.deliveryNote === 'string' ? record.deliveryNote.trim() : ''
  const replyNote = typeof record.replyNote === 'string' ? record.replyNote.trim() : ''
  const earliestRequestDate = typeof record.earliestRequestDate === 'string' ? record.earliestRequestDate.trim() : ''
  if (earliestRequestDate && !isCalendarDate(earliestRequestDate)) {
    issues.push('earliestRequestDate must be a real calendar date in YYYY-MM-DD.')
  }
  const shopAvailableFrom = parseOptionalCalendarDate(record, 'shopAvailableFrom', issues)
  const shopAvailableUntil = parseOptionalCalendarDate(record, 'shopAvailableUntil', issues)
  const seasonalStartsOn = parseOptionalCalendarDate(record, 'seasonalStartsOn', issues)
  const seasonalEndsOn = parseOptionalCalendarDate(record, 'seasonalEndsOn', issues)
  const seasonalHeadline = typeof record.seasonalHeadline === 'string' ? record.seasonalHeadline.trim() : undefined
  if (record.seasonalHeadline != null && typeof record.seasonalHeadline !== 'string') {
    issues.push('seasonalHeadline must be a string.')
  } else if (seasonalHeadline && seasonalHeadline.length > 120) {
    issues.push('seasonalHeadline must be 120 characters or fewer.')
  }
  assertDateOrder(shopAvailableFrom, shopAvailableUntil, 'shopAvailableFrom', 'shopAvailableUntil', issues)
  if ((seasonalStartsOn && !seasonalEndsOn) || (!seasonalStartsOn && seasonalEndsOn)) {
    issues.push('seasonalStartsOn and seasonalEndsOn must both be set to open a seasonal window.')
  }
  assertDateOrder(seasonalStartsOn, seasonalEndsOn, 'seasonalStartsOn', 'seasonalEndsOn', issues)
  const deliveryFeeCents = parseNonNegativeInt(record.deliveryFeeCents, 0, 100000, 'deliveryFeeCents', issues)
  const freeDeliveryOverCents = parseNonNegativeInt(record.freeDeliveryOverCents, 0, 1_000_000, 'freeDeliveryOverCents', issues)
  const depositPercent = parseNonNegativeInt(record.depositPercent, 0, 100, 'depositPercent', issues)
  if (intro.length > 500) issues.push('intro must be 500 characters or fewer.')
  if (banner.length > 240) issues.push('banner must be 240 characters or fewer.')
  if (issues.length > 0) {
    throw new WorkspaceValidationError(issues)
  }
  return {
    enabled: record.enabled !== false,
    headline,
    intro,
    banner,
    earliestRequestDate,
    pickupNote,
    deliveryNote,
    deliveryFeeCents,
    freeDeliveryOverCents,
    depositPercent,
    replyNote,
    shopAvailableFrom,
    shopAvailableUntil,
    seasonalStartsOn,
    seasonalEndsOn,
    seasonalHeadline,
  }
}

export function parseShopRequestInput(value: unknown): ShopRequestInput {
  const record = asRecord(value)
  const issues: string[] = []
  const customerName = readString(record, 'customerName', issues, 80)
  const email = readString(record, 'email', issues, 120).toLowerCase()
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    issues.push('email must be a valid address.')
  }
  const phone = typeof record.phone === 'string' ? record.phone.trim() : ''
  if (phone.length > 40) issues.push('phone must be 40 characters or fewer.')
  const fulfillment = typeof record.fulfillment === 'string' ? record.fulfillment : ''
  if (!(FULFILLMENT_TYPES as readonly string[]).includes(fulfillment)) {
    issues.push('fulfillment must be pickup or local_delivery.')
  }
  const preferredDate = typeof record.preferredDate === 'string' ? record.preferredDate.trim() : ''
  if (!isCalendarDate(preferredDate)) {
    issues.push('preferredDate must be a real calendar date in YYYY-MM-DD.')
  }
  const locationId = typeof record.locationId === 'string' ? record.locationId.trim() : ''
  if (record.locationId != null && record.locationId !== '' && typeof record.locationId !== 'string') {
    issues.push('locationId must be a string.')
  }
  if (locationId.length > 80) {
    issues.push('locationId must be 80 characters or fewer.')
  }
  const notes = typeof record.notes === 'string' ? record.notes.trim() : ''
  if (notes.length > 1000) issues.push('notes must be 1000 characters or fewer.')
  const items = Array.isArray(record.items) ? record.items : []
  if (items.length === 0) issues.push('Add at least one item to the request.')
  if (items.length > 20) issues.push('A request can include at most 20 items.')
  const parsedItems = items.map((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      issues.push(`items[${index}] must be an object.`)
      return { catalogItemId: '', quantity: 0 }
    }
    const item = entry as Record<string, unknown>
    const catalogItemId = typeof item.catalogItemId === 'string' ? item.catalogItemId.trim() : ''
    const quantity = Number(item.quantity)
    if (!catalogItemId) issues.push(`items[${index}] needs a catalog item.`)
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
      issues.push(`items[${index}] needs a whole-number quantity between 1 and 100.`)
    }
    return { catalogItemId, quantity }
  })
  if (issues.length > 0) {
    throw new WorkspaceValidationError(issues)
  }
  return {
    customerName,
    email,
    phone,
    fulfillment: fulfillment as FulfillmentType,
    preferredDate,
    locationId,
    notes,
    items: parsedItems,
  }
}

export function parseRequestStatus(value: unknown): RequestStatus {
  if (typeof value !== 'string' || !(REQUEST_STATUSES as readonly string[]).includes(value)) {
    throw new WorkspaceValidationError(['status must be waitlisted, requested, confirmed, ready, completed, or declined.'])
  }
  return value as RequestStatus
}

export function parseInvoiceDepositInput(value: unknown): { amountCents: number } {
  const record = asRecord(value)
  const issues: string[] = []
  const amountCents = parseNonNegativeInt(record.amountCents, -1, 1_000_000, 'amountCents', issues)
  if (amountCents <= 0) {
    issues.push('amountCents must be an integer between 1 and 1000000.')
  }
  if (issues.length > 0) {
    throw new WorkspaceValidationError(issues)
  }
  return { amountCents }
}

export function parseProductionDate(value: unknown): string | undefined {
  if (value == null || value === '') return undefined
  if (typeof value !== 'string' || !isCalendarDate(value)) {
    throw new WorkspaceValidationError(['date must be a real calendar date in YYYY-MM-DD.'])
  }
  return value
}

export function parseProductionLocationId(value: unknown): string | undefined {
  if (value == null || value === '') return undefined
  if (typeof value !== 'string' || !value.trim()) {
    throw new WorkspaceValidationError(['locationId must be a string.'])
  }
  const locationId = value.trim()
  if (locationId.length > 80) {
    throw new WorkspaceValidationError(['locationId must be 80 characters or fewer.'])
  }
  return locationId
}

export function parseLocationCapacityUpdate(value: unknown): Record<string, number> {
  const record = asRecord(value)
  const issues: string[] = []
  const locationCapacities = parseLocationCapacities(record.locationCapacities, issues)
  if (!locationCapacities || Object.keys(locationCapacities).length === 0) {
    issues.push('locationCapacities must include at least one location.')
  }
  if (issues.length > 0) {
    throw new WorkspaceValidationError(issues)
  }
  return locationCapacities ?? {}
}

function parseLocationCapacities(value: unknown, issues: string[]): Record<string, number> | undefined {
  if (value == null || value === '') return undefined
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    issues.push('locationCapacities must be an object.')
    return undefined
  }
  const capacities: Record<string, number> = {}
  for (const [locationId, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!locationId.trim() || locationId.length > 80) {
      issues.push('locationCapacities keys must be location IDs.')
      continue
    }
    const numeric = typeof raw === 'number' ? raw : Number(raw)
    if (!Number.isInteger(numeric) || numeric < 0 || numeric > 10000) {
      issues.push(`locationCapacities.${locationId} must be an integer between 0 and 10000.`)
      continue
    }
    capacities[locationId] = numeric
  }
  return capacities
}

export function parseBakerySiteInput(value: unknown): BakerySiteInput {
  const record = asRecord(value)
  const issues: string[] = []
  const about = typeof record.about === 'string' ? record.about.trim() : ''
  if (record.about != null && typeof record.about !== 'string') {
    issues.push('about must be a string.')
  } else if (about.length > 800) {
    issues.push('about must be 800 characters or fewer.')
  }
  const siteAvailableFrom = parseOptionalCalendarDate(record, 'siteAvailableFrom', issues)
  const siteAvailableUntil = parseOptionalCalendarDate(record, 'siteAvailableUntil', issues)
  assertDateOrder(siteAvailableFrom, siteAvailableUntil, 'siteAvailableFrom', 'siteAvailableUntil', issues)
  if (issues.length > 0) {
    throw new WorkspaceValidationError(issues)
  }
  return {
    siteEnabled: record.siteEnabled !== false,
    about,
    siteAvailableFrom,
    siteAvailableUntil,
  }
}

export function parseWebsiteImportInput(value: unknown): WebsiteImportInput {
  const record = asRecord(value)
  const issues: string[] = []
  const url = typeof record.url === 'string' ? record.url.trim() : ''
  const html = typeof record.html === 'string' ? record.html : ''
  if (record.url != null && typeof record.url !== 'string') issues.push('url must be a string.')
  if (record.html != null && typeof record.html !== 'string') issues.push('html must be a string.')
  if (!url && !html.trim()) issues.push('Provide a public https url or pasted HTML.')
  if (url) {
    try {
      parsePublicWebsiteUrl(url)
    } catch (error) {
      if (error instanceof WorkspaceValidationError) issues.push(...error.issues)
      else issues.push('url must be a public https address.')
    }
  }
  if (html.length > 512_000) issues.push('html must be 512000 characters or fewer.')
  if (issues.length > 0) {
    throw new WorkspaceValidationError(issues)
  }
  return { url, html }
}

function isAiContextProvider(value: string): value is AiContextProvider | 'auto' {
  return value === 'auto' || (AI_CONTEXT_PROVIDERS as readonly string[]).includes(value)
}

export function parseAiContextImportInput(value: {
  provider?: unknown
  filename?: unknown
  text?: unknown
  bytes?: Uint8Array | null
}): AiContextImportInput {
  const issues: string[] = []
  const providerValue = typeof value.provider === 'string' && value.provider.trim() ? value.provider.trim() : 'auto'
  if (!isAiContextProvider(providerValue)) {
    issues.push('provider must be auto, chatgpt, claude, gemini, or other.')
  }
  const filename = typeof value.filename === 'string' ? value.filename.trim() : ''
  const text = typeof value.text === 'string' ? value.text : ''
  const bytes = value.bytes ?? null
  if (value.filename != null && typeof value.filename !== 'string') issues.push('filename must be a string.')
  if (value.text != null && typeof value.text !== 'string') issues.push('text must be a string.')
  if (!text.trim() && (!bytes || bytes.byteLength === 0)) {
    issues.push('Paste notes or upload a ChatGPT, Claude, or Gemini export.')
  }
  if (text.length > 8_000_000) issues.push('AI context imports must be 8 MB or smaller.')
  if (bytes && bytes.byteLength > 8_000_000) issues.push('AI context imports must be 8 MB or smaller.')
  if (issues.length > 0) {
    throw new WorkspaceValidationError(issues)
  }
  return {
    provider: providerValue as AiContextProvider | 'auto',
    filename,
    text,
    bytes,
  }
}

export function parseStorefrontSlug(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-z0-9-]{3,80}$/.test(value)) {
    throw new WorkspaceValidationError(['Shop address is invalid.'])
  }
  return value
}

const PHOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const MAX_PHOTO_BYTES = 1_500_000

export function parseCatalogPhotoUpload(contentType: string, bytes: Uint8Array): CatalogPhotoUpload {
  const issues: string[] = []
  const normalizedType = contentType.split(';')[0]?.trim().toLowerCase() ?? ''
  if (!PHOTO_TYPES.has(normalizedType)) {
    issues.push('Photo uploads must be JPEG, PNG, or WebP.')
  }
  if (bytes.byteLength === 0) {
    issues.push('Photo upload is empty.')
  } else if (bytes.byteLength > MAX_PHOTO_BYTES) {
    issues.push('Photo uploads must be 1.5 MB or smaller.')
  }
  if (issues.length > 0) {
    throw new WorkspaceValidationError(issues)
  }
  return { contentType: normalizedType, bytes }
}

export function parseSeedSampleCatalog(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  return (value as Record<string, unknown>).seedSampleCatalog === true
}

export function parseSalesCsv(value: unknown): Array<Omit<SalesRow, 'id' | 'bakeryId' | 'importedAt'>> {
  const csv = typeof value === 'string'
    ? value
    : value && typeof value === 'object' && !Array.isArray(value) && typeof (value as Record<string, unknown>).csv === 'string'
      ? String((value as Record<string, unknown>).csv)
      : ''
  const lines = csv.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  if (lines.length < 2) {
    throw new WorkspaceValidationError(['CSV sales import needs a header row and at least one data row.'])
  }
  const header = lines[0].split(',').map((cell) => cell.trim().toLowerCase())
  const itemIndex = header.indexOf('item')
  const quantityIndex = header.indexOf('quantity')
  const revenueIndex = header.indexOf('revenue')
  const dateIndex = header.indexOf('date')
  if (itemIndex < 0 || quantityIndex < 0 || revenueIndex < 0 || dateIndex < 0) {
    throw new WorkspaceValidationError(['CSV header must include item, quantity, revenue, and date.'])
  }
  if (lines.length > 501) {
    throw new WorkspaceValidationError(['CSV sales import is limited to 500 rows.'])
  }

  const issues: string[] = []
  const rows = lines.slice(1).map((line, index) => {
    const cells = line.split(',').map((cell) => cell.trim())
    const itemName = cells[itemIndex] ?? ''
    const quantity = Number(cells[quantityIndex])
    const revenue = Number(cells[revenueIndex])
    const soldOn = cells[dateIndex] ?? ''
    if (!itemName) issues.push(`Row ${index + 2} needs an item name.`)
    if (!Number.isInteger(quantity) || quantity < 0) issues.push(`Row ${index + 2} needs a whole-number quantity.`)
    if (!Number.isFinite(revenue) || revenue < 0) issues.push(`Row ${index + 2} needs a revenue amount.`)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(soldOn)) issues.push(`Row ${index + 2} needs a date in YYYY-MM-DD.`)
    return {
      itemName,
      quantity,
      revenueCents: Math.round(revenue * 100),
      soldOn,
    }
  })
  if (issues.length > 0) {
    throw new WorkspaceValidationError(issues)
  }
  return rows
}

function parseHours(value: unknown, issues: string[]): BakeryHours[] {
  if (!Array.isArray(value) || value.length !== WEEKDAYS.length) {
    issues.push('hours must include every weekday.')
    return defaultHours()
  }

  const seen = new Set<string>()
  const hours: BakeryHours[] = []
  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      issues.push('Each hours entry must be an object.')
      continue
    }
    const record = entry as Record<string, unknown>
    const day = typeof record.day === 'string' ? record.day : ''
    if (!isWeekday(day) || seen.has(day)) {
      issues.push('hours must use each weekday once.')
      continue
    }
    seen.add(day)
    const closed = record.closed === true
    const open = typeof record.open === 'string' ? record.open : ''
    const close = typeof record.close === 'string' ? record.close : ''
    if (!closed && (!TIME_PATTERN.test(open) || !TIME_PATTERN.test(close))) {
      issues.push(`${day} needs open and close times in HH:MM.`)
    }
    hours.push({ day, closed, open: closed ? '' : open, close: closed ? '' : close })
  }

  if (seen.size !== WEEKDAYS.length) {
    issues.push('hours must include every weekday.')
  }
  return hours
}

function parseLocations(value: unknown, issues: string[]): OnboardingInput['locations'] {
  if (!Array.isArray(value) || value.length === 0) {
    issues.push('Add at least one bakery location.')
    return []
  }
  if (value.length > 8) {
    issues.push('A bakery can have at most 8 locations in this milestone.')
  }

  return value.map((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      issues.push(`locations[${index}] must be an object.`)
      return { name: '', city: '', region: '' }
    }
    const record = entry as Record<string, unknown>
    const name = typeof record.name === 'string' ? record.name.trim() : ''
    const city = typeof record.city === 'string' ? record.city.trim() : ''
    const region = typeof record.region === 'string' ? record.region.trim() : ''
    if (!name || !city || !region) {
      issues.push(`locations[${index}] needs a name, city, and region.`)
    }
    return { name, city, region }
  })
}

export function parseCampaignDraftInput(value: unknown): CampaignDraftInput {
  const record = asRecord(value)
  const issues: string[] = []
  const title = readString(record, 'title', issues, 120)
  const detail = typeof record.detail === 'string' ? record.detail.trim() : ''
  if (typeof record.detail !== 'string') {
    issues.push('detail must be a string.')
  } else if (detail.length > 2000) {
    issues.push('detail must be 2000 characters or fewer.')
  }
  if (issues.length > 0) {
    throw new WorkspaceValidationError(issues)
  }
  return { title, detail }
}

export function parseMarketingDraftInput(value: unknown): { catalogItemId: string; ownerNote: string } {
  const record = asRecord(value)
  const issues: string[] = []
  const catalogItemId = readString(record, 'catalogItemId', issues, 80)
  const ownerNote = typeof record.ownerNote === 'string' ? record.ownerNote.trim() : ''
  if (record.ownerNote != null && typeof record.ownerNote !== 'string') {
    issues.push('ownerNote must be a string.')
  } else if (ownerNote.length > 240) {
    issues.push('ownerNote must be 240 characters or fewer.')
  }
  if (issues.length > 0) {
    throw new WorkspaceValidationError(issues)
  }
  return { catalogItemId, ownerNote }
}

export function parseBakeryId(value: unknown): string | undefined {
  if (value == null || value === '') return undefined
  if (typeof value !== 'string' || !value.trim()) {
    throw new WorkspaceValidationError(['bakeryId must be a string.'])
  }
  return value.trim()
}

export function parseBakeryDeletionInput(value: unknown): BakeryDeletionInput {
  const record = asRecord(value)
  const confirm = typeof record.confirm === 'string' ? record.confirm.trim() : ''
  if (!confirm) {
    throw new WorkspaceValidationError(['Type the bakery shop slug to confirm deletion.'])
  }
  if (confirm.length > 80) {
    throw new WorkspaceValidationError(['Deletion confirmation is too long.'])
  }
  return { confirm }
}

function parsePositiveQuantity(value: unknown, label: string, issues: string[]): number {
  const quantity = parseNonNegativeInt(value, -1, 1_000_000, label, issues)
  if (quantity <= 0) {
    issues.push(`${label} must be an integer between 1 and 1000000.`)
  }
  return quantity
}

export function parseIngredientInput(value: unknown): IngredientInput {
  const record = asRecord(value)
  const issues: string[] = []
  const name = readString(record, 'name', issues, 80)
  const unitValue = typeof record.unit === 'string' ? record.unit : ''
  if (!(INGREDIENT_UNITS as readonly string[]).includes(unitValue)) {
    issues.push(`unit must be ${INGREDIENT_UNITS.join(', ')}.`)
  }
  const onHandQuantity = parseNonNegativeInt(record.onHandQuantity, 0, 1_000_000, 'onHandQuantity', issues)
  let costPerUnitCents: number | null = null
  if (record.costPerUnitCents != null && record.costPerUnitCents !== '') {
    costPerUnitCents = parseNonNegativeInt(record.costPerUnitCents, -1, 1_000_000, 'costPerUnitCents', issues)
    if (costPerUnitCents < 0) {
      issues.push('costPerUnitCents must be an integer between 0 and 1000000.')
      costPerUnitCents = null
    }
  }
  if (issues.length > 0) {
    throw new WorkspaceValidationError(issues)
  }
  return {
    name,
    unit: unitValue as IngredientUnit,
    onHandQuantity,
    costPerUnitCents,
  }
}

export function parseRecipeInput(value: unknown): RecipeInput {
  const record = asRecord(value)
  const issues: string[] = []
  const catalogItemId = readString(record, 'catalogItemId', issues, 80)
  const yieldQuantity = parsePositiveQuantity(record.yieldQuantity ?? 1, 'yieldQuantity', issues)
  const notes = typeof record.notes === 'string' ? record.notes.trim() : ''
  if (notes.length > 500) issues.push('notes must be 500 characters or fewer.')
  if (!Array.isArray(record.ingredients) || record.ingredients.length === 0) {
    issues.push('ingredients must include at least one line.')
  }
  const ingredients = Array.isArray(record.ingredients)
    ? record.ingredients.map((entry, index) => {
      const line = entry && typeof entry === 'object' && !Array.isArray(entry) ? entry as Record<string, unknown> : {}
      const ingredientId = typeof line.ingredientId === 'string' ? line.ingredientId.trim() : ''
      if (!ingredientId) issues.push(`ingredients[${index}].ingredientId is required.`)
      const quantity = parsePositiveQuantity(line.quantity, `ingredients[${index}].quantity`, issues)
      return { ingredientId, quantity }
    })
    : []
  if (ingredients.length > 40) issues.push('ingredients must contain 40 lines or fewer.')
  if (issues.length > 0) {
    throw new WorkspaceValidationError(issues)
  }
  return { catalogItemId, yieldQuantity, notes, ingredients }
}

export function parseInventoryEventInput(value: unknown, expectedKind?: InventoryEventKind): InventoryEventInput {
  const record = asRecord(value)
  const issues: string[] = []
  const ingredientId = readString(record, 'ingredientId', issues, 80)
  const kindValue = expectedKind ?? (typeof record.kind === 'string' ? record.kind : '')
  if (!(INVENTORY_EVENT_KINDS as readonly string[]).includes(kindValue)) {
    issues.push('kind must be purchase or waste.')
  }
  const quantity = parsePositiveQuantity(record.quantity, 'quantity', issues)
  const occurredOn = typeof record.occurredOn === 'string' ? record.occurredOn.trim() : ''
  if (!isCalendarDate(occurredOn)) {
    issues.push('occurredOn must be a real calendar date in YYYY-MM-DD.')
  }
  const note = typeof record.note === 'string' ? record.note.trim() : ''
  if (note.length > 240) issues.push('note must be 240 characters or fewer.')
  let costCents: number | null = null
  if (record.costCents != null && record.costCents !== '') {
    costCents = parseNonNegativeInt(record.costCents, -1, 1_000_000, 'costCents', issues)
    if (costCents < 0) {
      issues.push('costCents must be an integer between 0 and 1000000.')
      costCents = null
    }
  }
  if (issues.length > 0) {
    throw new WorkspaceValidationError(issues)
  }
  return { ingredientId, kind: kindValue as InventoryEventKind, quantity, costCents, occurredOn, note }
}

function isAnalyticsEventName(value: string): value is AnalyticsEventName {
  return (ANALYTICS_EVENT_NAMES as readonly string[]).includes(value)
}

function isAnalyticsSurface(value: string): value is AnalyticsSurface {
  return (ANALYTICS_SURFACES as readonly string[]).includes(value)
}

function parseAnalyticsPath(value: unknown, issues: string[]): string {
  if (typeof value !== 'string') {
    issues.push('path must be a string.')
    return '/'
  }
  const trimmed = value.trim()
  if (!trimmed.startsWith('/') || trimmed.includes('?') || trimmed.includes('#') || trimmed.includes('://')) {
    issues.push('path must be a local path without a query or host.')
    return '/'
  }
  if (trimmed.length > 120) {
    issues.push('path must be 120 characters or fewer.')
  }
  if (trimmed !== '/' && !/^\/[A-Za-z0-9/_-]*$/.test(trimmed)) {
    issues.push('path contains unsupported characters.')
  }
  return trimmed || '/'
}

function isAdSpendPlatform(value: string): value is AdSpendPlatform {
  return (AD_SPEND_PLATFORMS as readonly string[]).includes(value)
}

export function parseBakeryAdsInput(value: unknown): BakeryAdsSettings {
  const record = asRecord(value)
  const issues: string[] = []
  const metaPixelId = typeof record.metaPixelId === 'string' ? record.metaPixelId.trim() : ''
  const googleAdsId = typeof record.googleAdsId === 'string' ? record.googleAdsId.trim().toUpperCase() : ''
  const googleConversionLabel = typeof record.googleConversionLabel === 'string' ? record.googleConversionLabel.trim() : ''
  if (typeof record.metaPixelId !== 'string' && record.metaPixelId != null) {
    issues.push('metaPixelId must be a string.')
  }
  if (typeof record.googleAdsId !== 'string' && record.googleAdsId != null) {
    issues.push('googleAdsId must be a string.')
  }
  if (typeof record.googleConversionLabel !== 'string' && record.googleConversionLabel != null) {
    issues.push('googleConversionLabel must be a string.')
  }
  if (metaPixelId && !/^\d{5,20}$/.test(metaPixelId)) {
    issues.push('metaPixelId must be 5 to 20 digits.')
  }
  if (googleAdsId && !/^AW-\d{6,12}$/.test(googleAdsId)) {
    issues.push('googleAdsId must look like AW-123456789.')
  }
  if (googleConversionLabel && !/^[A-Za-z0-9_-]{1,40}$/.test(googleConversionLabel)) {
    issues.push('googleConversionLabel must be 1 to 40 letters, numbers, underscores, or hyphens.')
  }
  if (googleConversionLabel && !googleAdsId) {
    issues.push('googleConversionLabel needs a googleAdsId.')
  }
  if (issues.length > 0) {
    throw new WorkspaceValidationError(issues)
  }
  return { metaPixelId, googleAdsId, googleConversionLabel }
}

export function parseAdSpendInput(value: unknown): AdSpendInput {
  const record = asRecord(value)
  const issues: string[] = []
  const amountCents = parseNonNegativeInt(record.amountCents, -1, 10_000_000, 'amountCents', issues)
  if (amountCents <= 0) {
    issues.push('amountCents must be an integer between 1 and 10000000.')
  }
  const spentOn = typeof record.spentOn === 'string' ? record.spentOn.trim() : ''
  if (!isCalendarDate(spentOn)) {
    issues.push('spentOn must be a real calendar date in YYYY-MM-DD.')
  }
  const platformValue = typeof record.platform === 'string' ? record.platform.trim() : ''
  if (!isAdSpendPlatform(platformValue)) {
    issues.push('platform must be meta, google, or other.')
  }
  const note = typeof record.note === 'string' ? record.note.trim() : ''
  if (note.length > 200) {
    issues.push('note must be 200 characters or fewer.')
  }
  if (issues.length > 0) {
    throw new WorkspaceValidationError(issues)
  }
  return {
    amountCents,
    spentOn,
    platform: platformValue as AdSpendPlatform,
    note,
  }
}

export function parsePublicAnalyticsIntake(value: unknown): AnalyticsEventInput {
  const record = asRecord(value)
  const issues: string[] = []
  const nameValue = typeof record.name === 'string' ? record.name.trim() : ''
  if (!isAnalyticsEventName(nameValue)) {
    issues.push('name must be a first-party analytics event.')
  }
  const path = parseAnalyticsPath(record.path, issues)
  const surfaceValue = typeof record.surface === 'string' ? record.surface.trim() : ''
  if (!isAnalyticsSurface(surfaceValue)) {
    issues.push('surface must be doughforge, shop, site, or workspace.')
  }
  let slug = ''
  if (record.slug != null && record.slug !== '') {
    if (typeof record.slug !== 'string' || !/^[a-z0-9-]{3,80}$/.test(record.slug.trim())) {
      issues.push('slug is invalid.')
    } else {
      slug = record.slug.trim()
    }
  }
  if (issues.length > 0) {
    throw new WorkspaceValidationError(issues)
  }
  return {
    name: nameValue as AnalyticsEventName,
    path,
    surface: surfaceValue as AnalyticsSurface,
    slug,
  }
}
