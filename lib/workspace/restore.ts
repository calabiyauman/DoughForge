import { randomUUID } from 'crypto'
import { analyticsEventIsRetained, analyticsRetentionCutoffIso, isAnalyticsEventName } from '@/lib/workspace/analytics'
import { WorkspaceValidationError } from '@/lib/workspace/errors'
import { normalizeBakery, normalizeCatalogItem, normalizeShopRequest } from '@/lib/workspace/profile'
import { sanitizeBakeryAds } from '@/lib/workspace/ads'
import { parsePaymentHandles } from '@/lib/payments/handles'
import { MAX_IDEAS, MAX_REMINDER_ANSWERS, parseCampaignPlan, parseIdeaInput } from '@/lib/workspace/marketing'
import { isCalendarDate, PHOTO_TYPES } from '@/lib/workspace/validation'
import { preferences } from '@/lib/trends/preferences'
import {
  AD_SPEND_PLATFORMS,
  AI_CONTEXT_CUE_KINDS,
  AI_CONTEXT_PROVIDERS,
  ANALYTICS_SURFACES,
  CAMPAIGN_STATUSES,
  INGREDIENT_UNITS,
  INVENTORY_EVENT_KINDS,
  INVOICE_STATUSES,
  ITEM_FULFILLMENT,
  MEMBERSHIP_ROLES,
  REQUEST_STATUSES,
  WEEKDAYS,
  type AdSpendPlatform,
  type AdSpendRecord,
  type AiContextCue,
  type AiContextCueKind,
  type AiContextImportRecord,
  type AiContextProvider,
  type AnalyticsEvent,
  type AnalyticsSurface,
  type Bakery,
  type BakeryAdsSettings,
  type BakeryHours,
  type BakeryPrivacyExport,
  type BakeryRestoreInput,
  type BakeryRestorePreview,
  type BakeryTenantRestoreSnapshot,
  type Campaign,
  type CampaignStatus,
  type CatalogItem,
  type CatalogPhoto,
  type Idea,
  type Ingredient,
  type IngredientUnit,
  type InventoryEvent,
  type InventoryEventKind,
  type Invoice,
  type InvoiceStatus,
  type ItemFulfillment,
  type Location,
  type Membership,
  type MembershipRole,
  type Recipe,
  type ReminderAnswer,
  type RequestStatus,
  type SalesRow,
  type ShopRequest,
  type StorefrontSettings,
  type Weekday,
} from '@/lib/workspace/types'

const SECRET_KEY_PATTERN = /(password|secret|token|cookie|session|mongodb_uri|better_auth|authorization)/i

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new WorkspaceValidationError([`${label} must be a JSON object.`])
  }
  return value as Record<string, unknown>
}

function asArray(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new WorkspaceValidationError([`${label} must be an array.`])
  }
  return value
}

function readString(record: Record<string, unknown>, key: string, label: string, allowEmpty = false): string {
  const value = record[key]
  if (typeof value !== 'string') {
    throw new WorkspaceValidationError([`${label}.${key} must be a string.`])
  }
  if (!allowEmpty && !value.trim()) {
    throw new WorkspaceValidationError([`${label}.${key} is required.`])
  }
  return value
}

function readNumber(record: Record<string, unknown>, key: string, label: string): number {
  const value = record[key]
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new WorkspaceValidationError([`${label}.${key} must be a number.`])
  }
  return value
}

function isMembershipRole(value: string): value is MembershipRole {
  return (MEMBERSHIP_ROLES as readonly string[]).includes(value)
}

function isCampaignStatus(value: string): value is CampaignStatus {
  return (CAMPAIGN_STATUSES as readonly string[]).includes(value)
}

function isRequestStatus(value: string): value is RequestStatus {
  return (REQUEST_STATUSES as readonly string[]).includes(value)
}

function isInvoiceStatus(value: string): value is InvoiceStatus {
  return (INVOICE_STATUSES as readonly string[]).includes(value)
}

function isIngredientUnit(value: string): value is IngredientUnit {
  return (INGREDIENT_UNITS as readonly string[]).includes(value)
}

function isInventoryEventKind(value: string): value is InventoryEventKind {
  return (INVENTORY_EVENT_KINDS as readonly string[]).includes(value)
}

function isItemFulfillment(value: string): value is ItemFulfillment {
  return (ITEM_FULFILLMENT as readonly string[]).includes(value)
}

function isWeekday(value: string): value is Weekday {
  return (WEEKDAYS as readonly string[]).includes(value)
}

function isAnalyticsSurface(value: string): value is AnalyticsSurface {
  return (ANALYTICS_SURFACES as readonly string[]).includes(value)
}

export function collectSecretKeys(value: unknown, path = ''): string[] {
  if (!value || typeof value !== 'object') return []
  if (Array.isArray(value)) {
    return value.flatMap((entry, index) => collectSecretKeys(entry, `${path}[${index}]`))
  }
  const found: string[] = []
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    const nextPath = path ? `${path}.${key}` : key
    if (SECRET_KEY_PATTERN.test(key)) {
      found.push(nextPath)
      continue
    }
    found.push(...collectSecretKeys(nested, nextPath))
  }
  return found
}

export function stripSecretKeys(value: unknown): unknown {
  if (!value || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map((entry) => stripSecretKeys(entry))
  const cleaned: Record<string, unknown> = {}
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if (SECRET_KEY_PATTERN.test(key)) continue
    cleaned[key] = stripSecretKeys(nested)
  }
  return cleaned
}

function assertBakeryId(actual: string, expectedBakeryId: string, label: string) {
  if (actual !== expectedBakeryId) {
    throw new WorkspaceValidationError([`${label} belongs to another bakery and cannot be restored.`])
  }
}

function parseStorefront(value: unknown, bakeryId: string): StorefrontSettings {
  const record = asRecord(value, 'bakery.storefront')
  return {
    slug: readString(record, 'slug', 'bakery.storefront'),
    enabled: record.enabled !== false,
    headline: typeof record.headline === 'string' ? record.headline : '',
    intro: typeof record.intro === 'string' ? record.intro : '',
    banner: typeof record.banner === 'string' ? record.banner : '',
    earliestRequestDate: typeof record.earliestRequestDate === 'string' ? record.earliestRequestDate : '',
    pickupNote: typeof record.pickupNote === 'string' ? record.pickupNote : '',
    deliveryNote: typeof record.deliveryNote === 'string' ? record.deliveryNote : '',
    deliveryFeeCents: typeof record.deliveryFeeCents === 'number' ? record.deliveryFeeCents : 0,
    freeDeliveryOverCents: typeof record.freeDeliveryOverCents === 'number' ? record.freeDeliveryOverCents : 0,
    depositPercent: typeof record.depositPercent === 'number' ? record.depositPercent : 0,
    replyNote: typeof record.replyNote === 'string' ? record.replyNote : '',
    siteEnabled: record.siteEnabled !== false,
    about: typeof record.about === 'string' ? record.about : '',
    importedFromUrl: typeof record.importedFromUrl === 'string' ? record.importedFromUrl : '',
    shopAvailableFrom: typeof record.shopAvailableFrom === 'string' ? record.shopAvailableFrom : '',
    shopAvailableUntil: typeof record.shopAvailableUntil === 'string' ? record.shopAvailableUntil : '',
    siteAvailableFrom: typeof record.siteAvailableFrom === 'string' ? record.siteAvailableFrom : '',
    siteAvailableUntil: typeof record.siteAvailableUntil === 'string' ? record.siteAvailableUntil : '',
    seasonalStartsOn: typeof record.seasonalStartsOn === 'string' ? record.seasonalStartsOn : '',
    seasonalEndsOn: typeof record.seasonalEndsOn === 'string' ? record.seasonalEndsOn : '',
    seasonalHeadline: typeof record.seasonalHeadline === 'string' ? record.seasonalHeadline : '',
    pickupWindows: record.pickupWindows && typeof record.pickupWindows === 'object' && !Array.isArray(record.pickupWindows)
      ? Object.fromEntries(Object.entries(record.pickupWindows as Record<string, unknown>).filter(([id, rows]) => /^[a-zA-Z0-9_-]{1,80}$/.test(id) && Array.isArray(rows)).map(([id, rows]) => [id, (rows as unknown[]).filter((row): row is string => typeof row === 'string' && row.length <= 60 && !/[\p{C}]/u.test(row)).slice(0, 16)]))
      : {},
    dailyItemLimits: record.dailyItemLimits && typeof record.dailyItemLimits === 'object' && !Array.isArray(record.dailyItemLimits)
      ? Object.fromEntries(Object.entries(record.dailyItemLimits as Record<string, unknown>).filter(([id, limit]) => /^[a-zA-Z0-9_-]{1,80}$/.test(id) && typeof limit === 'number' && Number.isInteger(limit) && limit >= 0 && limit <= 10000).map(([id, limit]) => [id, limit as number]))
      : {},
    showRemaining: record.showRemaining === true,
    autoConfirmFixed: record.autoConfirmFixed === true,
    pickupReminders: record.pickupReminders === true,
  }
}

function parseHours(value: unknown): BakeryHours[] {
  return asArray(value, 'bakery.hours').map((entry, index) => {
    const record = asRecord(entry, `bakery.hours[${index}]`)
    const day = readString(record, 'day', `bakery.hours[${index}]`)
    if (!isWeekday(day)) {
      throw new WorkspaceValidationError([`bakery.hours[${index}].day is invalid.`])
    }
    return {
      day,
      closed: record.closed === true,
      open: typeof record.open === 'string' ? record.open : '',
      close: typeof record.close === 'string' ? record.close : '',
    }
  })
}

function isAdSpendPlatform(value: string): value is AdSpendPlatform {
  return (AD_SPEND_PLATFORMS as readonly string[]).includes(value)
}

function parseBakeryAds(value: unknown): BakeryAdsSettings {
  if (value == null) {
    return sanitizeBakeryAds(undefined)
  }
  const record = asRecord(value, 'bakery.ads')
  return sanitizeBakeryAds({
    metaPixelId: typeof record.metaPixelId === 'string' ? record.metaPixelId : '',
    googleAdsId: typeof record.googleAdsId === 'string' ? record.googleAdsId : '',
    googleConversionLabel: typeof record.googleConversionLabel === 'string' ? record.googleConversionLabel : '',
  })
}

function parseAdSpendRecord(value: unknown, expectedBakeryId: string, index: number): AdSpendRecord {
  const record = asRecord(value, `adSpend[${index}]`)
  const bakeryId = readString(record, 'bakeryId', `adSpend[${index}]`)
  assertBakeryId(bakeryId, expectedBakeryId, `adSpend[${index}]`)
  const platform = readString(record, 'platform', `adSpend[${index}]`)
  if (!isAdSpendPlatform(platform)) {
    throw new WorkspaceValidationError([`adSpend[${index}].platform is invalid.`])
  }
  const amountCents = readNumber(record, 'amountCents', `adSpend[${index}]`)
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    throw new WorkspaceValidationError([`adSpend[${index}].amountCents must be a positive integer.`])
  }
  const spentOn = readString(record, 'spentOn', `adSpend[${index}]`)
  if (!isCalendarDate(spentOn)) {
    throw new WorkspaceValidationError([`adSpend[${index}].spentOn must be a real calendar date in YYYY-MM-DD.`])
  }
  return {
    id: readString(record, 'id', `adSpend[${index}]`),
    bakeryId: expectedBakeryId,
    amountCents,
    spentOn,
    platform,
    note: typeof record.note === 'string' ? record.note : '',
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString(),
  }
}

function isAiContextProvider(value: string): value is AiContextProvider {
  return (AI_CONTEXT_PROVIDERS as readonly string[]).includes(value)
}

function isAiContextCueKind(value: string): value is AiContextCueKind {
  return (AI_CONTEXT_CUE_KINDS as readonly string[]).includes(value)
}

function parseAiContextImport(value: unknown, expectedBakeryId: string, index: number): AiContextImportRecord {
  const record = asRecord(value, `aiContext.imports[${index}]`)
  const bakeryId = readString(record, 'bakeryId', `aiContext.imports[${index}]`)
  assertBakeryId(bakeryId, expectedBakeryId, `aiContext.imports[${index}]`)
  const provider = readString(record, 'provider', `aiContext.imports[${index}]`)
  if (!isAiContextProvider(provider)) {
    throw new WorkspaceValidationError([`aiContext.imports[${index}].provider is invalid.`])
  }
  const conversations = asArray(record.conversations ?? [], `aiContext.imports[${index}].conversations`).map((entry, conversationIndex) => {
    const conversation = asRecord(entry, `aiContext.imports[${index}].conversations[${conversationIndex}]`)
    return {
      id: readString(conversation, 'id', `aiContext.imports[${index}].conversations[${conversationIndex}]`),
      title: readString(conversation, 'title', `aiContext.imports[${index}].conversations[${conversationIndex}]`, true),
      excerpt: typeof conversation.excerpt === 'string' ? conversation.excerpt : '',
      messageCount: typeof conversation.messageCount === 'number' && Number.isFinite(conversation.messageCount) ? conversation.messageCount : 0,
    }
  })
  const cues = asArray(record.cues ?? [], `aiContext.imports[${index}].cues`).flatMap((entry, cueIndex) => {
    const cue = asRecord(entry, `aiContext.imports[${index}].cues[${cueIndex}]`)
    const kind = typeof cue.kind === 'string' ? cue.kind : ''
    if (!isAiContextCueKind(kind)) return []
    const parsed: AiContextCue = {
      kind,
      name: typeof cue.name === 'string' ? cue.name : '',
      detail: typeof cue.detail === 'string' ? cue.detail : '',
      priceCents: typeof cue.priceCents === 'number' && Number.isFinite(cue.priceCents) ? cue.priceCents : null,
    }
    return parsed.name ? [parsed] : []
  })
  return {
    id: readString(record, 'id', `aiContext.imports[${index}]`),
    bakeryId: expectedBakeryId,
    provider,
    conversationCount: typeof record.conversationCount === 'number' ? record.conversationCount : conversations.length,
    messageCount: typeof record.messageCount === 'number' ? record.messageCount : 0,
    conversations,
    cues,
    notes: asArray(record.notes ?? [], `aiContext.imports[${index}].notes`).filter((note): note is string => typeof note === 'string'),
    importedAt: typeof record.importedAt === 'string' ? record.importedAt : new Date().toISOString(),
  }
}

function parseBakery(value: unknown, expectedBakeryId: string): Bakery {
  const record = asRecord(value, 'bakery')
  const id = readString(record, 'id', 'bakery')
  if (id !== expectedBakeryId) {
    throw new WorkspaceValidationError(['This backup belongs to another bakery and cannot be restored here.'])
  }
  const tone = typeof record.tone === 'string' ? record.tone : 'Warm'
  const branding = asRecord(record.branding ?? { primaryColor: '#354edb' }, 'bakery.branding')
  const goals = asRecord(record.goals ?? { weeklyOrders: 40, weeklyRevenueCents: 120000 }, 'bakery.goals')
  return normalizeBakery({
    id: expectedBakeryId,
    name: readString(record, 'name', 'bakery'),
    timezone: readString(record, 'timezone', 'bakery'),
    tone: tone === 'Direct' || tone === 'Playful' ? tone : 'Warm',
    branding: {
      primaryColor: typeof branding.primaryColor === 'string' ? branding.primaryColor : '#354edb',
    },
    hours: parseHours(record.hours ?? []),
    goals: {
      weeklyOrders: typeof goals.weeklyOrders === 'number' ? goals.weeklyOrders : 40,
      weeklyRevenueCents: typeof goals.weeklyRevenueCents === 'number' ? goals.weeklyRevenueCents : 120000,
    },
    voiceSample: typeof record.voiceSample === 'string' ? record.voiceSample : '',
    defaultLeadTimeHours: typeof record.defaultLeadTimeHours === 'number' ? record.defaultLeadTimeHours : 24,
    storefront: parseStorefront(record.storefront, expectedBakeryId),
    ads: parseBakeryAds(record.ads),
    logoId: typeof record.logoId === 'string' ? record.logoId : '',
    // Always written, so restoring an older backup clears handles saved since. A bad handle stops the restore.
    payments: record.payments == null ? { venmo: '', cashApp: '' } : parsePaymentHandles(asRecord(record.payments, 'bakery.payments')),
    chatButton: record.chatButton !== false,
    onboardingComplete: record.onboardingComplete !== false,
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString(),
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : new Date().toISOString(),
  })
}

function parseMembership(value: unknown, expectedBakeryId: string, index: number): Membership {
  const record = asRecord(value, `memberships[${index}]`)
  const bakeryId = readString(record, 'bakeryId', `memberships[${index}]`)
  assertBakeryId(bakeryId, expectedBakeryId, `memberships[${index}]`)
  const role = readString(record, 'role', `memberships[${index}]`)
  if (!isMembershipRole(role)) {
    throw new WorkspaceValidationError([`memberships[${index}].role is invalid.`])
  }
  return {
    id: readString(record, 'id', `memberships[${index}]`),
    bakeryId: expectedBakeryId,
    userId: readString(record, 'userId', `memberships[${index}]`),
    role,
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString(),
  }
}

function parseLocation(value: unknown, expectedBakeryId: string, index: number): Location {
  const record = asRecord(value, `locations[${index}]`)
  const bakeryId = readString(record, 'bakeryId', `locations[${index}]`)
  assertBakeryId(bakeryId, expectedBakeryId, `locations[${index}]`)
  const events = preferences(record.events)
  if (record.events != null && !events) throw new WorkspaceValidationError(['Invalid event preferences in backup.'])
  return {
    ...(events && { events }),
    id: readString(record, 'id', `locations[${index}]`),
    bakeryId: expectedBakeryId,
    name: readString(record, 'name', `locations[${index}]`),
    city: readString(record, 'city', `locations[${index}]`),
    region: readString(record, 'region', `locations[${index}]`),
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString(),
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : new Date().toISOString(),
  }
}

function parseCampaign(value: unknown, expectedBakeryId: string, index: number): Campaign {
  const record = asRecord(value, `campaigns[${index}]`)
  const bakeryId = readString(record, 'bakeryId', `campaigns[${index}]`)
  assertBakeryId(bakeryId, expectedBakeryId, `campaigns[${index}]`)
  const status = typeof record.status === 'string' ? record.status : 'draft'
  if (!isCampaignStatus(status)) {
    throw new WorkspaceValidationError([`campaigns[${index}].status is invalid.`])
  }
  const issues: string[] = []
  const plan = parseCampaignPlan(record, issues)
  if (issues.length) throw new WorkspaceValidationError([`campaigns[${index}]: ${issues[0]}`])
  return {
    ...plan,
    id: readString(record, 'id', `campaigns[${index}]`),
    bakeryId: expectedBakeryId,
    title: readString(record, 'title', `campaigns[${index}]`),
    detail: typeof record.detail === 'string' ? record.detail : '',
    status,
    createdBy: typeof record.createdBy === 'string' ? record.createdBy : '',
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString(),
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : new Date().toISOString(),
  }
}

function parseIdea(value: unknown, expectedBakeryId: string, index: number): Idea {
  const record = asRecord(value, `ideas[${index}]`)
  assertBakeryId(readString(record, 'bakeryId', `ideas[${index}]`), expectedBakeryId, `ideas[${index}]`)
  return {
    ...parseIdeaInput(record),
    id: readString(record, 'id', `ideas[${index}]`),
    bakeryId: expectedBakeryId,
    createdBy: typeof record.createdBy === 'string' ? record.createdBy : '',
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString(),
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : new Date().toISOString(),
  }
}

function parseReminderAnswerRecord(value: unknown, expectedBakeryId: string, index: number): ReminderAnswer {
  const label = `reminderAnswers[${index}]`
  const record = asRecord(value, label)
  assertBakeryId(readString(record, 'bakeryId', label), expectedBakeryId, label)
  const until = readString(record, 'until', label)
  if (!isCalendarDate(until)) throw new WorkspaceValidationError([`${label}.until must be a real calendar date in YYYY-MM-DD.`])
  return {
    id: readString(record, 'id', label),
    bakeryId: expectedBakeryId,
    key: readString(record, 'key', label),
    until,
    answeredAt: typeof record.answeredAt === 'string' ? record.answeredAt : new Date().toISOString(),
  }
}

function parseCatalogItem(value: unknown, expectedBakeryId: string, index: number): CatalogItem {
  const record = asRecord(value, `catalog[${index}]`)
  const bakeryId = readString(record, 'bakeryId', `catalog[${index}]`)
  assertBakeryId(bakeryId, expectedBakeryId, `catalog[${index}]`)
  const fulfillment = typeof record.fulfillment === 'string' ? record.fulfillment : 'both'
  if (!isItemFulfillment(fulfillment)) {
    throw new WorkspaceValidationError([`catalog[${index}].fulfillment is invalid.`])
  }
  const locationCapacities = record.locationCapacities && typeof record.locationCapacities === 'object' && !Array.isArray(record.locationCapacities)
    ? Object.fromEntries(
      Object.entries(record.locationCapacities as Record<string, unknown>).map(([locationId, capacity]) => {
        if (typeof capacity !== 'number' || !Number.isFinite(capacity)) {
          throw new WorkspaceValidationError([`catalog[${index}].locationCapacities.${locationId} must be a number.`])
        }
        return [locationId, capacity]
      })
    )
    : {}
  return normalizeCatalogItem({
    id: readString(record, 'id', `catalog[${index}]`),
    bakeryId: expectedBakeryId,
    name: readString(record, 'name', `catalog[${index}]`),
    priceCents: readNumber(record, 'priceCents', `catalog[${index}]`),
    costCents: typeof record.costCents === 'number' ? record.costCents : null,
    photoUrl: typeof record.photoUrl === 'string' ? record.photoUrl : '',
    photoId: typeof record.photoId === 'string' ? record.photoId : '',
    dailyCapacity: typeof record.dailyCapacity === 'number' ? record.dailyCapacity : 0,
    locationCapacities,
    leadTimeHours: typeof record.leadTimeHours === 'number' ? record.leadTimeHours : 24,
    description: typeof record.description === 'string' ? record.description : '',
    category: typeof record.category === 'string' ? record.category : 'Bakery',
    occasion: typeof record.occasion === 'string' ? record.occasion : '',
    priceNote: typeof record.priceNote === 'string' ? record.priceNote : '',
    noticeLabel: typeof record.noticeLabel === 'string' ? record.noticeLabel : '',
    fulfillment,
    listedOnShop: record.listedOnShop !== false,
    seasonal: record.seasonal === true,
    ctaLabel: typeof record.ctaLabel === 'string' ? record.ctaLabel : 'Add to request',
    pricingType: record.pricingType === 'fixed' ? 'fixed' : 'starting_at',
    availableWeekdays: Array.isArray(record.availableWeekdays) ? record.availableWeekdays.filter(isWeekday) : [],
    availableFrom: typeof record.availableFrom === 'string' && isCalendarDate(record.availableFrom) ? record.availableFrom : '',
    availableUntil: typeof record.availableUntil === 'string' && isCalendarDate(record.availableUntil) ? record.availableUntil : '',
    orderBy: typeof record.orderBy === 'string' && isCalendarDate(record.orderBy) ? record.orderBy : '',
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString(),
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : new Date().toISOString(),
  })
}

function parsePhoto(value: unknown, expectedBakeryId: string, index: number): CatalogPhoto {
  const record = asRecord(value, `photos[${index}]`)
  const bakeryId = readString(record, 'bakeryId', `photos[${index}]`)
  assertBakeryId(bakeryId, expectedBakeryId, `photos[${index}]`)
  return {
    id: readString(record, 'id', `photos[${index}]`),
    bakeryId: expectedBakeryId,
    // Some photos are public, so an edited backup can't turn one into a web page.
    contentType: typeof record.contentType === 'string' && PHOTO_TYPES.has(record.contentType) ? record.contentType : 'image/jpeg',
    byteSize: typeof record.byteSize === 'number' ? record.byteSize : 0,
    ...(typeof record.caption === 'string' && record.caption && { caption: record.caption.slice(0, 120) }),
    ...(typeof record.addedBy === 'string' && record.addedBy && { addedBy: record.addedBy }),
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString(),
  }
}

function parseSalesRow(value: unknown, expectedBakeryId: string, index: number): SalesRow {
  const record = asRecord(value, `sales[${index}]`)
  const bakeryId = readString(record, 'bakeryId', `sales[${index}]`)
  assertBakeryId(bakeryId, expectedBakeryId, `sales[${index}]`)
  return {
    id: readString(record, 'id', `sales[${index}]`),
    bakeryId: expectedBakeryId,
    itemName: readString(record, 'itemName', `sales[${index}]`),
    quantity: readNumber(record, 'quantity', `sales[${index}]`),
    revenueCents: readNumber(record, 'revenueCents', `sales[${index}]`),
    soldOn: readString(record, 'soldOn', `sales[${index}]`),
    ...(typeof record.periodStart === 'string' && isCalendarDate(record.periodStart) && { periodStart: record.periodStart }),
    ...(typeof record.importKey === 'string' && { importKey: record.importKey }),
    ...(record.origin === 'square' && { origin: 'square' as const }),
    ...(typeof record.locationId === 'string' && record.locationId && { locationId: record.locationId }),
    importedAt: typeof record.importedAt === 'string' ? record.importedAt : new Date().toISOString(),
  }
}

function parseRequest(value: unknown, expectedBakeryId: string, index: number): ShopRequest {
  const record = asRecord(value, `requests[${index}]`)
  const bakeryId = readString(record, 'bakeryId', `requests[${index}]`)
  assertBakeryId(bakeryId, expectedBakeryId, `requests[${index}]`)
  const status = readString(record, 'status', `requests[${index}]`)
  if (!isRequestStatus(status)) {
    throw new WorkspaceValidationError([`requests[${index}].status is invalid.`])
  }
  const fulfillment = readString(record, 'fulfillment', `requests[${index}]`)
  if (fulfillment !== 'pickup' && fulfillment !== 'local_delivery') {
    throw new WorkspaceValidationError([`requests[${index}].fulfillment is invalid.`])
  }
  const items = asArray(record.items ?? [], `requests[${index}].items`).map((entry, itemIndex) => {
    const item = asRecord(entry, `requests[${index}].items[${itemIndex}]`)
    return {
      catalogItemId: readString(item, 'catalogItemId', `requests[${index}].items[${itemIndex}]`),
      name: readString(item, 'name', `requests[${index}].items[${itemIndex}]`),
      quantity: readNumber(item, 'quantity', `requests[${index}].items[${itemIndex}]`),
      unitPriceCents: readNumber(item, 'unitPriceCents', `requests[${index}].items[${itemIndex}]`),
    }
  })
  return normalizeShopRequest({
    id: readString(record, 'id', `requests[${index}]`),
    bakeryId: expectedBakeryId,
    customerName: readString(record, 'customerName', `requests[${index}]`),
    // Orders taken from Messenger or Instagram may have no email.
    email: record.email === '' ? '' : readString(record, 'email', `requests[${index}]`),
    phone: typeof record.phone === 'string' ? record.phone : '',
    fulfillment,
    preferredDate: readString(record, 'preferredDate', `requests[${index}]`),
    pickupWindow: typeof record.pickupWindow === 'string' ? record.pickupWindow.slice(0, 60) : '',
    locationId: typeof record.locationId === 'string' ? record.locationId : '',
    locationName: typeof record.locationName === 'string' ? record.locationName : '',
    notes: typeof record.notes === 'string' ? record.notes : '',
    items,
    estimatedSubtotalCents: typeof record.estimatedSubtotalCents === 'number' ? record.estimatedSubtotalCents : 0,
    estimatedDeliveryFeeCents: typeof record.estimatedDeliveryFeeCents === 'number' ? record.estimatedDeliveryFeeCents : 0,
    status,
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString(),
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : new Date().toISOString(),
  })
}

function parseInvoice(value: unknown, expectedBakeryId: string, index: number): Invoice {
  const record = asRecord(value, `invoices[${index}]`)
  const bakeryId = readString(record, 'bakeryId', `invoices[${index}]`)
  assertBakeryId(bakeryId, expectedBakeryId, `invoices[${index}]`)
  const status = readString(record, 'status', `invoices[${index}]`)
  if (!isInvoiceStatus(status)) {
    throw new WorkspaceValidationError([`invoices[${index}].status is invalid.`])
  }
  const items = asArray(record.items ?? [], `invoices[${index}].items`).map((entry, itemIndex) => {
    const item = asRecord(entry, `invoices[${index}].items[${itemIndex}]`)
    return {
      catalogItemId: readString(item, 'catalogItemId', `invoices[${index}].items[${itemIndex}]`),
      name: readString(item, 'name', `invoices[${index}].items[${itemIndex}]`),
      quantity: readNumber(item, 'quantity', `invoices[${index}].items[${itemIndex}]`),
      unitPriceCents: readNumber(item, 'unitPriceCents', `invoices[${index}].items[${itemIndex}]`),
    }
  })
  return {
    id: readString(record, 'id', `invoices[${index}]`),
    bakeryId: expectedBakeryId,
    requestId: readString(record, 'requestId', `invoices[${index}]`),
    customerName: typeof record.customerName === 'string' ? record.customerName : '',
    items,
    subtotalCents: typeof record.subtotalCents === 'number' ? record.subtotalCents : 0,
    deliveryFeeCents: typeof record.deliveryFeeCents === 'number' ? record.deliveryFeeCents : 0,
    totalCents: typeof record.totalCents === 'number' ? record.totalCents : 0,
    depositPercent: typeof record.depositPercent === 'number' ? record.depositPercent : 0,
    depositDueCents: typeof record.depositDueCents === 'number' ? record.depositDueCents : 0,
    depositRecordedCents: typeof record.depositRecordedCents === 'number' ? record.depositRecordedCents : 0,
    balanceDueCents: typeof record.balanceDueCents === 'number' ? record.balanceDueCents : 0,
    status,
    note: typeof record.note === 'string' ? record.note : '',
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString(),
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : new Date().toISOString(),
  }
}

function parseIngredient(value: unknown, expectedBakeryId: string, index: number): Ingredient {
  const record = asRecord(value, `ingredients[${index}]`)
  const bakeryId = readString(record, 'bakeryId', `ingredients[${index}]`)
  assertBakeryId(bakeryId, expectedBakeryId, `ingredients[${index}]`)
  const unit = readString(record, 'unit', `ingredients[${index}]`)
  if (!isIngredientUnit(unit)) {
    throw new WorkspaceValidationError([`ingredients[${index}].unit is invalid.`])
  }
  return {
    id: readString(record, 'id', `ingredients[${index}]`),
    bakeryId: expectedBakeryId,
    name: readString(record, 'name', `ingredients[${index}]`),
    unit,
    onHandQuantity: typeof record.onHandQuantity === 'number' ? record.onHandQuantity : 0,
    costPerUnitCents: typeof record.costPerUnitCents === 'number' ? record.costPerUnitCents : null,
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString(),
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : new Date().toISOString(),
  }
}

function parseRecipe(value: unknown, expectedBakeryId: string, index: number): Recipe {
  const record = asRecord(value, `recipes[${index}]`)
  const bakeryId = readString(record, 'bakeryId', `recipes[${index}]`)
  assertBakeryId(bakeryId, expectedBakeryId, `recipes[${index}]`)
  const ingredients = asArray(record.ingredients ?? [], `recipes[${index}].ingredients`).map((entry, ingredientIndex) => {
    const ingredient = asRecord(entry, `recipes[${index}].ingredients[${ingredientIndex}]`)
    return {
      ingredientId: readString(ingredient, 'ingredientId', `recipes[${index}].ingredients[${ingredientIndex}]`),
      name: typeof ingredient.name === 'string' ? ingredient.name : '',
      quantity: readNumber(ingredient, 'quantity', `recipes[${index}].ingredients[${ingredientIndex}]`),
      unit: typeof ingredient.unit === 'string' && isIngredientUnit(ingredient.unit) ? ingredient.unit : 'g',
    }
  })
  return {
    id: readString(record, 'id', `recipes[${index}]`),
    bakeryId: expectedBakeryId,
    catalogItemId: readString(record, 'catalogItemId', `recipes[${index}]`),
    catalogItemName: typeof record.catalogItemName === 'string' ? record.catalogItemName : '',
    yieldQuantity: typeof record.yieldQuantity === 'number' ? record.yieldQuantity : 1,
    ingredients,
    notes: typeof record.notes === 'string' ? record.notes : '',
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString(),
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : new Date().toISOString(),
  }
}

function parseInventoryEvent(value: unknown, expectedBakeryId: string, index: number): InventoryEvent {
  const record = asRecord(value, `inventoryEvents[${index}]`)
  const bakeryId = readString(record, 'bakeryId', `inventoryEvents[${index}]`)
  assertBakeryId(bakeryId, expectedBakeryId, `inventoryEvents[${index}]`)
  const kind = readString(record, 'kind', `inventoryEvents[${index}]`)
  if (!isInventoryEventKind(kind)) {
    throw new WorkspaceValidationError([`inventoryEvents[${index}].kind is invalid.`])
  }
  return {
    id: readString(record, 'id', `inventoryEvents[${index}]`),
    bakeryId: expectedBakeryId,
    ingredientId: readString(record, 'ingredientId', `inventoryEvents[${index}]`),
    ingredientName: typeof record.ingredientName === 'string' ? record.ingredientName : '',
    kind,
    quantity: typeof record.quantity === 'number' ? record.quantity : 0,
    costCents: typeof record.costCents === 'number' ? record.costCents : null,
    occurredOn: typeof record.occurredOn === 'string' ? record.occurredOn : '',
    note: typeof record.note === 'string' ? record.note : '',
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString(),
  }
}

function parseAnalyticsEvents(value: unknown, expectedBakeryId: string): AnalyticsEvent[] {
  const analytics = asRecord(value, 'analytics')
  const events = asArray(analytics.events ?? [], 'analytics.events')
  const cutoff = analyticsRetentionCutoffIso()
  return events.flatMap((entry, index) => {
    const record = asRecord(entry, `analytics.events[${index}]`)
    const name = readString(record, 'name', `analytics.events[${index}]`)
    const surface = readString(record, 'surface', `analytics.events[${index}]`)
    if (!isAnalyticsEventName(name) || !isAnalyticsSurface(surface)) {
      throw new WorkspaceValidationError([`analytics.events[${index}] is invalid.`])
    }
    const createdAt = readString(record, 'createdAt', `analytics.events[${index}]`)
    if (!analyticsEventIsRetained(createdAt, cutoff)) return []
    return [{
      id: randomUUID(),
      bakeryId: expectedBakeryId,
      name,
      path: typeof record.path === 'string' ? record.path : '/',
      surface,
      createdAt,
    }]
  })
}

export function parseBakeryRestoreInput(value: unknown): BakeryRestoreInput {
  const record = asRecord(value, 'restore request')
  const exportPayload = record.export ?? record.backup
  if (!exportPayload) {
    throw new WorkspaceValidationError(['Choose a backup file you downloaded from DoughForge.'])
  }
  const dryRun = record.dryRun === true
  const confirm = typeof record.confirm === 'string' ? record.confirm.trim() : ''
  if (!dryRun && !confirm) {
    throw new WorkspaceValidationError(['Type the text shown on the page to confirm.'])
  }
  if (confirm.length > 80) {
    throw new WorkspaceValidationError(['Restore confirmation is too long.'])
  }
  return { confirm, dryRun, export: exportPayload }
}

export function buildBakeryRestoreSnapshot(
  rawExport: unknown,
  expectedBakeryId: string,
  actorUserId: string,
  actorRole: MembershipRole,
  photoIdsWithBytes: Set<string>
): { snapshot: BakeryTenantRestoreSnapshot; preview: BakeryRestorePreview; export: BakeryPrivacyExport | null } {
  const secretsIgnored = collectSecretKeys(rawExport)
  const cleaned = stripSecretKeys(rawExport)
  const record = asRecord(cleaned, 'bakery export')
  const bakery = parseBakery(record.bakery, expectedBakeryId)
  const memberships = asArray(record.memberships, 'memberships').map((entry, index) => parseMembership(entry, expectedBakeryId, index))
  const restoredActor = memberships.find((membership) => membership.userId === actorUserId)
  const ownerStillPresent = memberships.some((membership) => membership.role === 'owner')
  if (!ownerStillPresent) {
    throw new WorkspaceValidationError(['This backup would remove every bakery owner and cannot be applied.'])
  }
  if (!restoredActor) {
    throw new WorkspaceValidationError(['This backup would remove the signed-in bakery member and cannot be applied.'])
  }
  if (actorRole === 'owner' && restoredActor.role !== 'owner') {
    throw new WorkspaceValidationError(['This backup would remove the restoring owner and cannot be applied.'])
  }
  const locations = asArray(record.locations, 'locations').map((entry, index) => parseLocation(entry, expectedBakeryId, index))
  const locationIds = new Set(locations.map((location) => location.id))
  const catalog = asArray(record.catalog, 'catalog').map((entry, index) => parseCatalogItem(entry, expectedBakeryId, index))
  for (const item of catalog) {
    for (const locationId of Object.keys(item.locationCapacities)) {
      if (!locationIds.has(locationId)) {
        throw new WorkspaceValidationError([`Catalog item ${item.name} references a location that is not in this bakery backup.`])
      }
    }
  }
  const photos = asArray(record.photos ?? [], 'photos').map((entry, index) => parsePhoto(entry, expectedBakeryId, index))
  const keptPhotos = photos.filter((photo) => photoIdsWithBytes.has(photo.id))
  const keptPhotoIds = new Set(keptPhotos.map((photo) => photo.id))
  const catalogWithPhotos = catalog.map((item) => (
    item.photoId && !keptPhotoIds.has(item.photoId) ? { ...item, photoId: '' } : item
  ))
  const campaigns = asArray(record.campaigns ?? [], 'campaigns').map((entry, index) => parseCampaign(entry, expectedBakeryId, index))
    .map((campaign) => campaign.photoId && !keptPhotoIds.has(campaign.photoId) ? { ...campaign, photoId: '' } : campaign)
  // Backups made before December 27, 2026 don't have these.
  const ideas = asArray(record.ideas ?? [], 'ideas').map((entry, index) => parseIdea(entry, expectedBakeryId, index))
  const reminderAnswers = asArray(record.reminderAnswers ?? [], 'reminderAnswers').map((entry, index) => parseReminderAnswerRecord(entry, expectedBakeryId, index))
  if (ideas.length > MAX_IDEAS || reminderAnswers.length > MAX_REMINDER_ANSWERS || new Set(reminderAnswers.map(({ key }) => key)).size !== reminderAnswers.length) {
    throw new WorkspaceValidationError(['This backup has more saved ideas or reminders than a bakery can keep.'])
  }
  const sales = asArray(record.sales ?? [], 'sales').map((entry, index) => parseSalesRow(entry, expectedBakeryId, index))
  const requests = asArray(record.requests, 'requests').map((entry, index) => parseRequest(entry, expectedBakeryId, index))
  const requestIds = new Set(requests.map((request) => request.id))
  const invoices = asArray(record.invoices ?? [], 'invoices').map((entry, index) => parseInvoice(entry, expectedBakeryId, index))
  for (const invoice of invoices) {
    if (!requestIds.has(invoice.requestId)) {
      throw new WorkspaceValidationError(['An invoice in this backup does not match a request in the same bakery.'])
    }
  }
  const ingredients = asArray(record.ingredients ?? [], 'ingredients').map((entry, index) => parseIngredient(entry, expectedBakeryId, index))
  const ingredientIds = new Set(ingredients.map((ingredient) => ingredient.id))
  const catalogIds = new Set(catalogWithPhotos.map((item) => item.id))
  const recipes = asArray(record.recipes ?? [], 'recipes').map((entry, index) => parseRecipe(entry, expectedBakeryId, index))
  for (const recipe of recipes) {
    if (!catalogIds.has(recipe.catalogItemId)) {
      throw new WorkspaceValidationError(['A recipe in this backup does not match a catalog item in the same bakery.'])
    }
    for (const ingredient of recipe.ingredients) {
      if (!ingredientIds.has(ingredient.ingredientId)) {
        throw new WorkspaceValidationError(['A recipe in this backup does not match an ingredient in the same bakery.'])
      }
    }
  }
  const inventoryEvents = asArray(record.inventoryEvents ?? [], 'inventoryEvents').map((entry, index) => parseInventoryEvent(entry, expectedBakeryId, index))
  const adSpend = asArray(record.adSpend ?? [], 'adSpend').map((entry, index) => parseAdSpendRecord(entry, expectedBakeryId, index))
  const aiContextRecord = record.aiContext == null ? { imports: [] } : asRecord(record.aiContext, 'aiContext')
  const aiContextImports = asArray(aiContextRecord.imports ?? [], 'aiContext.imports').map((entry, index) => parseAiContextImport(entry, expectedBakeryId, index))
  const analyticsEvents = parseAnalyticsEvents(record.analytics ?? { events: [] }, expectedBakeryId)

  const snapshot: BakeryTenantRestoreSnapshot = {
    bakery: bakery.logoId && !keptPhotoIds.has(bakery.logoId) ? { ...bakery, logoId: '' } : bakery,
    memberships,
    locations,
    campaigns,
    ideas,
    reminderAnswers,
    catalog: catalogWithPhotos,
    photos: keptPhotos,
    sales,
    requests,
    invoices,
    ingredients,
    recipes,
    inventoryEvents,
    adSpend,
    aiContextImports,
    analyticsEvents,
  }

  return {
    snapshot,
    export: null,
    preview: {
      dryRun: true,
      bakeryId: expectedBakeryId,
      slug: bakery.storefront.slug,
      bakeryName: bakery.name,
      secretsIgnored,
      photosKept: keptPhotos.length,
      photosSkippedWithoutBytes: photos.length - keptPhotos.length,
      counts: {
        memberships: memberships.length,
        locations: locations.length,
        campaigns: campaigns.length,
        ideas: ideas.length,
        reminderAnswers: reminderAnswers.length,
        catalog: catalogWithPhotos.length,
        photos: photos.length,
        sales: sales.length,
        requests: requests.length,
        invoices: invoices.length,
        ingredients: ingredients.length,
        recipes: recipes.length,
        inventoryEvents: inventoryEvents.length,
        adSpend: adSpend.length,
        aiContextImports: aiContextImports.length,
        analyticsEvents: analyticsEvents.length,
      },
    },
  }
}

export function roundTripOperationalExport(backup: BakeryPrivacyExport) {
  return {
    bakeryId: backup.bakery.id,
    slug: backup.bakery.storefront.slug,
    name: backup.bakery.name,
    catalog: backup.catalog.map((item) => ({ id: item.id, name: item.name, priceCents: item.priceCents })),
    requests: backup.requests.map((request) => ({ id: request.id, email: request.email, status: request.status })),
    invoices: backup.invoices.map((invoice) => ({ id: invoice.id, requestId: invoice.requestId, status: invoice.status })),
    ingredients: backup.ingredients.map((ingredient) => ({ id: ingredient.id, name: ingredient.name })),
    recipes: backup.recipes.map((recipe) => ({ id: recipe.id, catalogItemId: recipe.catalogItemId })),
    sales: backup.sales.map((row) => ({ id: row.id, itemName: row.itemName, quantity: row.quantity })),
    locations: backup.locations.map((location) => location.id),
  }
}
