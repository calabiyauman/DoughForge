import { randomUUID } from 'crypto'
import { isDeepStrictEqual } from 'node:util'
import {
  WorkspaceAuthError,
  WorkspaceError,
  WorkspaceExpiredError,
  WorkspaceForbiddenError,
  WorkspaceNotFoundError,
  WorkspaceValidationError,
} from '@/lib/workspace/errors'
import { assertKillSwitchOpen, isKillSwitchSurfaceDisabled } from '@/lib/workspace/killSwitch'
import {
  catalogItemIsPubliclyListed,
  expiredShopMessage,
  expiredSiteMessage,
  publicStorefrontHeadline,
  seasonalWindowIsOpen,
  shopLinkState,
  siteLinkState,
} from '@/lib/workspace/publicAvailability'
import { assertMembershipAction, roleAllows, type WorkspaceAction } from '@/lib/workspace/authorization'
import { SAMPLE_PILOT_CATALOG } from '@/lib/workspace/pilotFixture'
import { sanitizeBakeryAds } from '@/lib/workspace/ads'
import { buildAiContextPack, previewAiContextFromInput } from '@/lib/workspace/aiContextImport'
import { PRODUCT_CHANGED, toPublicCatalogItem } from '@/lib/workspace/profile'
import { buildLocalRecommendations } from '@/lib/workspace/recommendations'
import { buildLocalBakeryReport } from '@/lib/workspace/reporting'
import {
  employeeCanChangePhoto, libraryPhotos, MAX_CAMPAIGNS, MAX_IDEAS, MAX_PHOTO_TOTAL_BYTES, MAX_PHOTOS, MAX_REMINDER_ANSWERS, openReminders, photoUses, REMINDER_OFF, WEEKLY_REMINDER,
} from '@/lib/workspace/marketing'
import { buildMarketingDrafts } from '@/lib/workspace/marketingDrafts'
import { applyInventoryDelta } from '@/lib/workspace/inventory'
import { buildProductionList } from '@/lib/workspace/productionList'
import type { ParsedSale } from '@/lib/workspace/salesCsv'
import { assertCanSetLocation, planSales, planSalesImport, type SalesImportInput, type SalesImportPreview } from '@/lib/workspace/salesImport'
import {
  dailyCapacityForLocation,
  expandLocationCapacities,
  requestFitsCapacity, waitlistPromotions,
  reservedQuantity, remainingDailyItems,
  sanitizeLocationCapacities,
} from '@/lib/workspace/capacity'
import { locationLabel, toPublicLocation } from '@/lib/workspace/locations'
import { isCalendarDate } from '@/lib/workspace/calendarDate'
import { onlyLocation } from '@/lib/workspace/salesLocations'
import { applyRecordedDeposit, buildInvoiceFromRequest } from '@/lib/workspace/invoices'
import { parsePublicWebsiteUrl, parseWebsiteHtml, type WebsitePageReader } from '@/lib/workspace/websiteImport'
import type { WorkspaceStore } from '@/lib/workspace/store'
import { emptyUsage, snapshotUsageJson, usageFromSnapshotParts } from '@/lib/workspace/usage'
import { ANALYTICS_RETENTION_DAYS, summarizeBakeryAnalytics, toBakeryAnalyticsEventView } from '@/lib/workspace/analytics'
import type { WorkspaceHealth } from '@/lib/workspace/health'
import { buildBakerySupportView } from '@/lib/workspace/support'
import { buildBakeryRestoreSnapshot } from '@/lib/workspace/restore'
import type {
  AdSpendInput,
  AdSpendRecord,
  AiContextImportInput,
  AiContextImportRecord,
  AiContextPack,
  AiContextPreview,
  AnalyticsEventInput,
  AnalyticsEventName,
  AnalyticsSurface,
  AnalyticsVisit,
  Bakery,
  BakeryAdsSettings,
  PublicBakeryAdsTags,
  BakeryAnalyticsSummary,
  BakerySupportView,
  BakeryDeletionInput,
  BakeryDeletionResult,
  BakeryPrivacyExport,
  BakeryRestoreInput,
  BakeryRestorePreview,
  BakeryRestoreResult,
  Campaign,
  CampaignDraftInput,
  CatalogItem,
  CatalogItemInput,
  CatalogPhoto,
  BakerySiteInput,
  CatalogPhotoUpload,
  GeneratedCampaignDraft,
  Idea,
  IdeaInput,
  Ingredient,
  IngredientInput,
  InventoryEvent,
  InventoryEventInput,
  Invoice,
  LocalBakeryReport,
  Location,
  LocationCapacityRow,
  MarketingDraftInput,
  Membership,
  OnboardingInput,
  ProductionList,
  PublicBakerySite,
  PublicStorefront,
  Recipe,
  RecipeInput,
  ReminderAnswer,
  ReminderAnswerInput,
  RequestStatus,
  SalesRow,
  ShopRequest,
  ShopRequestInput,
  StorefrontInput,
  WebsiteImportInput,
  WebsiteImportPreview,
  WorkspaceActor,
  WorkspaceSnapshot,
} from '@/lib/workspace/types'

function nowIso(): string {
  return new Date().toISOString()
}

function requireActor(actor: WorkspaceActor | null): WorkspaceActor {
  if (!actor?.userId) {
    throw new WorkspaceAuthError()
  }
  return actor
}

export async function resolveMembership(
  store: WorkspaceStore,
  userId: string,
  bakeryId?: string
): Promise<Membership | null> {
  if (bakeryId) {
    return store.findMembership(userId, bakeryId)
  }
  const memberships = await store.findMembershipsByUser(userId)
  return memberships[0] ?? null
}

async function recordAnalyticsEvent(
  store: WorkspaceStore,
  input: {
    bakeryId: string | null
    name: AnalyticsEventName
    path: string
    surface: AnalyticsSurface
    visit?: AnalyticsVisit
  }
): Promise<void> {
  await store.createAnalyticsEvent({
    id: randomUUID(),
    bakeryId: input.bakeryId,
    name: input.name,
    path: input.path,
    surface: input.surface,
    createdAt: nowIso(),
    ...(input.visit && { visit: input.visit }),
  })
}

async function requireBakeryPhoto(store: WorkspaceStore, bakeryId: string, photoId: string) {
  if (!photoId) return
  const photo = await store.getPhoto(photoId)
  if (!photo || photo.bakeryId !== bakeryId) {
    throw new WorkspaceNotFoundError('Catalog photo was not found.')
  }
  // It goes away when the bakery changes its picture, so nothing else may rely on it.
  if ((await store.getBakery(bakeryId))?.logoId === photoId) throw new WorkspaceValidationError(['That’s your bakery picture. Choose another photo here.'])
}

async function buildSnapshot(store: WorkspaceStore, membership: Membership): Promise<WorkspaceSnapshot> {
  const bakery = await store.getBakery(membership.bakeryId)
  if (!bakery) {
    throw new WorkspaceNotFoundError('Bakery profile was not found.')
  }

  const locations = await store.listLocations(bakery.id)
  const catalog = (await store.listCatalog(bakery.id)).map((item) => ({
    ...item,
    locationCapacities: expandLocationCapacities(item, locations),
  }))
  const campaigns = await store.listCampaigns(bakery.id)
  const ideas = await store.listIdeas(bakery.id)
  const reminderAnswers = await store.listReminderAnswers(bakery.id)
  const sales = await store.listSales(bakery.id)
  const photos = await store.listPhotos(bakery.id)
  const requests = await store.listRequests(bakery.id)
  const invoices = await store.listInvoices(bakery.id)
  const ingredients = await store.listIngredients(bakery.id)
  const recipes = await store.listRecipes(bakery.id)
  const inventoryEvents = await store.listInventoryEvents(bakery.id)
  const adSpend = await store.listAdSpend(bakery.id)
  const aiContext = buildAiContextPack(await store.listAiContextImports(bakery.id))
  const usage = usageFromSnapshotParts(
    snapshotUsageJson({ bakery, locations, campaigns, catalog, sales, photos }),
    catalog.length,
    campaigns.length,
    sales.length,
    photos
  )
  return {
    bakery,
    membership,
    locations,
    campaigns,
    ideas,
    reminderAnswers,
    catalog,
    sales,
    photos,
    requests,
    invoices,
    ingredients,
    recipes,
    inventoryEvents,
    adSpend,
    aiContext,
    usage,
    recommendations: buildLocalRecommendations(bakery, catalog, sales, new Date(), requests),
    report: buildLocalBakeryReport(bakery, catalog, sales, requests, campaigns, new Date(), adSpend),
  }
}

export async function getWorkspaceSnapshot(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  bakeryId?: string
): Promise<WorkspaceSnapshot | null> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    if (bakeryId) {
      throw new WorkspaceForbiddenError()
    }
    return null
  }

  assertMembershipAction(membership, membership.bakeryId, 'read-bakery')
  return buildSnapshot(store, membership)
}

export async function getPlannerProfile(store: WorkspaceStore, actor: WorkspaceActor | null, locationId?: string) {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId)
  if (!membership || membership.userId !== user.userId) throw new WorkspaceForbiddenError()
  assertMembershipAction(membership, membership.bakeryId, 'read-bakery')
  const bakery = await store.getBakery(membership.bakeryId)
  if (!bakery?.onboardingComplete || bakery.id !== membership.bakeryId) throw new WorkspaceForbiddenError()
  const locations = (await store.listLocations(bakery.id)).filter(l => l.bakeryId === bakery.id)
  const selected = locationId === undefined
    ? locations.find(l => l.events?.enabled) ?? locations[0]
    : locations.find(l => l.id === locationId)
  if (!selected) throw new WorkspaceNotFoundError('Bakery location was not found.')
  return { locations, selected, timezone: bakery.timezone, role: membership.role }
}

function assertKnownLocationCapacities(capacities: Record<string, number> | undefined, locations: Location[]) {
  if (!capacities) return
  const allowed = new Set(locations.map((location) => location.id))
  for (const locationId of Object.keys(capacities)) {
    if (!allowed.has(locationId)) {
      throw new WorkspaceValidationError(['locationCapacities can only include this bakery’s locations.'])
    }
  }
}

async function catalogInputForBakery(
  store: WorkspaceStore,
  bakeryId: string,
  input: CatalogItemInput,
  existing?: CatalogItem
): Promise<CatalogItemInput> {
  const locations = await store.listLocations(bakeryId)
  const requested = input.locationCapacities ?? existing?.locationCapacities
  assertKnownLocationCapacities(requested, locations)
  return {
    ...input,
    locationCapacities: sanitizeLocationCapacities(requested ?? {}, locations, input.dailyCapacity),
  }
}

function locationCapacityRows(catalog: CatalogItem[], locations: Location[]): LocationCapacityRow[] {
  return catalog.map((item) => ({
    catalogItemId: item.id,
    name: item.name,
    dailyCapacity: item.dailyCapacity,
    locations: locations.map((location) => ({
      locationId: location.id,
      name: locationLabel(location),
      dailyCapacity: dailyCapacityForLocation(item, location.id),
    })),
  }))
}

async function seedSampleCatalogIfEmpty(store: WorkspaceStore, bakeryId: string, now: string) {
  const existing = await store.listCatalog(bakeryId)
  if (existing.length > 0) return
  for (const item of SAMPLE_PILOT_CATALOG) {
    await store.createCatalogItem(bakeryId, await catalogInputForBakery(store, bakeryId, item), now)
  }
}

type EnvMap = Record<string, string | undefined>

export async function completeOnboarding(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: OnboardingInput,
  options: { seedSampleCatalog?: boolean; env?: EnvMap } = {}
): Promise<WorkspaceSnapshot> {
  const user = requireActor(actor)
  const existing = await store.findMembershipsByUser(user.userId)
  const now = nowIso()

  if (existing.length === 0) {
    assertKillSwitchOpen('new-onboarding', options.env)
    const created = await store.createBakeryWithOwner(user.userId, input, now)
    if (options.seedSampleCatalog) {
      await seedSampleCatalogIfEmpty(store, created.bakery.id, now)
    }
    await recordAnalyticsEvent(store, {
      bakeryId: created.bakery.id,
      name: 'onboarding_complete',
      path: '/workspace/onboarding',
      surface: 'workspace',
    })
    return buildSnapshot(store, created.membership)
  }

  const membership = existing[0]
  assertMembershipAction(membership, membership.bakeryId, 'update-bakery')
  const supplied = input.locations.flatMap(l => l.id ? [l.id] : [])
  if (supplied.length) {
    const known = new Set((await store.listLocations(membership.bakeryId)).map(l => l.id))
    if (new Set(supplied).size !== supplied.length || supplied.some(id => !known.has(id))) {
      throw new WorkspaceValidationError(['Reload your bakery profile to update these locations.'])
    }
  }
  await store.updateBakery(membership.bakeryId, input, now)
  if (options.seedSampleCatalog) {
    await seedSampleCatalogIfEmpty(store, membership.bakeryId, now)
  }
  return buildSnapshot(store, membership)
}

async function requireCampaignRoom(store: WorkspaceStore, bakeryId: string) {
  if ((await store.listCampaigns(bakeryId)).length >= MAX_CAMPAIGNS) {
    throw new WorkspaceValidationError([`You can keep up to ${MAX_CAMPAIGNS.toLocaleString('en-US')} campaigns. Delete some old ones first.`])
  }
}

export async function saveCampaignDraft(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: CampaignDraftInput,
  options: { bakeryId?: string; campaignId?: string } = {}
): Promise<Campaign> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, options.bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'write-campaigns')

  const now = nowIso()
  const { title, detail, ...plan } = input
  if (plan.photoId) await requireBakeryPhoto(store, membership.bakeryId, plan.photoId)
  if (!options.campaignId) {
    await requireCampaignRoom(store, membership.bakeryId)
    const created = await store.createCampaign(membership.bakeryId, user.userId, title, detail, now, plan)
    await recordAnalyticsEvent(store, {
      bakeryId: membership.bakeryId,
      name: 'campaign_draft_saved',
      path: '/workspace',
      surface: 'workspace',
    })
    return created
  }

  const campaign = await store.getCampaign(options.campaignId)
  if (!campaign || campaign.bakeryId !== membership.bakeryId) {
    throw new WorkspaceNotFoundError('Campaign draft was not found.')
  }
  const updated = await store.updateCampaign(campaign.id, title, detail, now, plan)
  await recordAnalyticsEvent(store, {
    bakeryId: membership.bakeryId,
    name: 'campaign_draft_saved',
    path: '/workspace',
    surface: 'workspace',
  })
  return updated
}

export async function approveCampaignDraft(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  campaignId: string,
  bakeryId?: string
): Promise<Campaign> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'approve-campaigns')
  const campaign = await store.getCampaign(campaignId)
  if (!campaign || campaign.bakeryId !== membership.bakeryId) {
    throw new WorkspaceNotFoundError('Campaign draft was not found.')
  }
  return store.updateCampaignStatus(campaign.id, 'approved', nowIso())
}

// Owners and managers can delete any campaign. Employees can delete a draft they made.
export async function deleteCampaign(store: WorkspaceStore, actor: WorkspaceActor | null, campaignId: string, bakeryId?: string): Promise<void> {
  const campaign = await getCampaignForActor(store, actor, campaignId, bakeryId)
  const membership = await requireMarketing(store, actor, bakeryId)
  const own = campaign.status === 'draft' && campaign.createdBy === membership.userId
  if (!own && !roleAllows(membership.role, 'approve-campaigns')) {
    throw new WorkspaceForbiddenError('Ask an owner or manager to delete this campaign.')
  }
  await store.deleteCampaign(membership.bakeryId, campaign.id)
  await store.deleteReminderAnswers(membership.bakeryId, [`photo:${campaign.id}`, `price:${campaign.id}`])
}

async function requireMarketing(store: WorkspaceStore, actor: WorkspaceActor | null, bakeryId?: string): Promise<Membership> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) throw new WorkspaceForbiddenError()
  return assertMembershipAction(membership, membership.bakeryId, 'write-campaigns')
}

async function bakeryToday(store: WorkspaceStore, bakeryId: string): Promise<string> {
  const bakery = await store.getBakery(bakeryId)
  if (!bakery) throw new WorkspaceNotFoundError('Bakery profile was not found.')
  return calendarDateInTimeZone(new Date(), bakery.timezone)
}

export async function saveIdea(store: WorkspaceStore, actor: WorkspaceActor | null, input: IdeaInput, options: { bakeryId?: string; ideaId?: string } = {}): Promise<Idea> {
  const membership = await requireMarketing(store, actor, options.bakeryId)
  const ideas = await store.listIdeas(membership.bakeryId)
  const current = options.ideaId ? ideas.find(({ id }) => id === options.ideaId) : undefined
  if (options.ideaId && !current) throw new WorkspaceNotFoundError('That idea was not found.')
  if (ideas.some(({ id, name }) => id !== current?.id && name.toLowerCase() === input.name.toLowerCase())) {
    throw new WorkspaceValidationError(['You already saved an idea with that name.'])
  }
  if (!current && ideas.length >= MAX_IDEAS) throw new WorkspaceValidationError([`You can keep up to ${MAX_IDEAS} ideas. Delete some old ones first.`])
  const now = nowIso()
  return store.saveIdea({
    ...input, id: current?.id ?? randomUUID(), bakeryId: membership.bakeryId,
    createdBy: current?.createdBy ?? membership.userId, createdAt: current?.createdAt ?? now, updatedAt: now,
  })
}

export async function deleteIdea(store: WorkspaceStore, actor: WorkspaceActor | null, ideaId: string, bakeryId?: string): Promise<void> {
  const membership = await requireMarketing(store, actor, bakeryId)
  const idea = await store.getIdea(ideaId)
  if (!idea || idea.bakeryId !== membership.bakeryId) throw new WorkspaceNotFoundError('That idea was not found.')
  await store.deleteIdea(membership.bakeryId, idea.id)
}

export async function answerReminder(store: WorkspaceStore, actor: WorkspaceActor | null, input: ReminderAnswerInput, bakeryId?: string): Promise<ReminderAnswer | null> {
  const membership = await requireMarketing(store, actor, bakeryId)
  const today = await bakeryToday(store, membership.bakeryId)
  if (input.days === null && input.key !== WEEKLY_REMINDER) throw new WorkspaceValidationError(['Only the weekly reminder can be turned off.'])
  const answers = await store.listReminderAnswers(membership.bakeryId)
  // Answers that have run out no longer do anything.
  const over = answers.filter(({ until }) => until <= today).map(({ key }) => key)
  if (input.days === 0) {
    await store.deleteReminderAnswers(membership.bakeryId, [...over, input.key])
    return null
  }
  const known = answers.some(({ key }) => key === input.key)
    || openReminders({ campaigns: await store.listCampaigns(membership.bakeryId), answers: [], today }).some(({ key }) => key === input.key)
    || input.key === WEEKLY_REMINDER
  if (!known) throw new WorkspaceNotFoundError('That reminder is already done.')
  await store.deleteReminderAnswers(membership.bakeryId, over.filter((key) => key !== input.key))
  if (answers.length - over.length >= MAX_REMINDER_ANSWERS) throw new WorkspaceValidationError(['Too many reminders are put off. Answer some first.'])
  return store.saveReminderAnswer({
    id: answers.find(({ key }) => key === input.key)?.id ?? randomUUID(), bakeryId: membership.bakeryId, key: input.key,
    until: input.days === null ? REMINDER_OFF : addDays(today, input.days), answeredAt: nowIso(),
  })
}

export async function getCampaignForActor(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  campaignId: string,
  bakeryId?: string
): Promise<Campaign> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'read-campaigns')
  const campaign = await store.getCampaign(campaignId)
  if (!campaign || campaign.bakeryId !== membership.bakeryId) {
    throw new WorkspaceNotFoundError('Campaign draft was not found.')
  }
  return campaign
}

export async function generateCampaignDraft(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: MarketingDraftInput,
  bakeryId?: string
): Promise<GeneratedCampaignDraft> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'write-campaigns')

  const bakery = await store.getBakery(membership.bakeryId)
  if (!bakery) {
    throw new WorkspaceNotFoundError('Bakery was not found.')
  }
  const item = await store.getCatalogItem(input.catalogItemId)
  if (!item || item.bakeryId !== membership.bakeryId) {
    throw new WorkspaceNotFoundError('Catalog item was not found.')
  }

  const locations = await store.listLocations(bakery.id)
  const catalog = await store.listCatalog(bakery.id)
  const sales = await store.listSales(bakery.id)
  const recommendations = buildLocalRecommendations(bakery, catalog, sales)
  const recommendation = recommendations.items.find((entry) => entry.catalogItemId === item.id) ?? null
  const today = calendarDateInTimeZone(new Date(), bakery.timezone)
  const canOrder = !isKillSwitchSurfaceDisabled('public-shop')
    && shopLinkState(bakery.storefront, today) === 'open'
    && catalogItemIsPubliclyListed(item, seasonalWindowIsOpen(bakery.storefront, today))
  const drafts = buildMarketingDrafts({
    bakery,
    canOrder,
    locations,
    item,
    recommendation,
    ownerNote: input.ownerNote,
  })
  await requireCampaignRoom(store, membership.bakeryId)
  const campaign = await store.createCampaign(
    membership.bakeryId,
    user.userId,
    item.name,
    [item.description.trim(), input.ownerNote].filter(Boolean).join('\n\n'),
    nowIso(),
    {
      photoId: item.photoId, price: `$${(item.priceCents / 100).toFixed(2)}`,
      channels: drafts.channels.map(({ channel }) => channel),
      posts: Object.fromEntries(drafts.channels.map(({ channel, subject, body }) => [channel, { subject, body }])),
    }
  )
  await recordAnalyticsEvent(store, {
    bakeryId: membership.bakeryId,
    name: 'campaign_draft_saved',
    path: '/workspace',
    surface: 'workspace',
  })

  return {
    campaign,
    channels: drafts.channels,
    photoReady: drafts.photoReady,
    photoNote: drafts.photoNote,
    costNote: drafts.costNote,
    planningNote: drafts.planningNote,
  }
}

export async function addCatalogItem(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: CatalogItemInput,
  bakeryId?: string
): Promise<CatalogItem> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'write-catalog')
  await requireBakeryPhoto(store, membership.bakeryId, input.photoId)
  return store.createCatalogItem(membership.bakeryId, await catalogInputForBakery(store, membership.bakeryId, input), nowIso())
}

// Every editable field, so a change to one can never drop another.
export function catalogInputOf({ id: _id, bakeryId: _bakeryId, createdAt: _createdAt, updatedAt: _updatedAt, ...input }: CatalogItem): CatalogItemInput {
  return input
}

// expected holds what the caller last saw; any difference refuses the save.
export async function updateCatalogItem(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  itemId: string,
  input: CatalogItemInput,
  bakeryId?: string,
  expected: Partial<CatalogItem> = {}
): Promise<CatalogItem> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'write-catalog')
  const item = await store.getCatalogItem(itemId)
  if (!item || item.bakeryId !== membership.bakeryId) {
    throw new WorkspaceNotFoundError('Catalog item was not found.')
  }
  if (!isDeepStrictEqual({ ...item, ...expected }, item)) throw new WorkspaceValidationError([PRODUCT_CHANGED])
  await requireBakeryPhoto(store, membership.bakeryId, input.photoId)
  return store.updateCatalogItem(item.id, await catalogInputForBakery(store, membership.bakeryId, {
    ...input,
    costCents: input.costCents === undefined ? item.costCents : input.costCents,
  }, item), nowIso(), item)
}

export async function uploadCatalogPhoto(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  upload: CatalogPhotoUpload,
  bakeryId?: string
): Promise<CatalogPhoto> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'add-photos')
  const bakery = await requireBakery(store, membership.bakeryId)
  const photos = await store.listPhotos(bakery.id)
  if (libraryPhotos({ bakery, photos }).length >= MAX_PHOTOS) throw new WorkspaceValidationError([`You can keep up to ${MAX_PHOTOS} photos. Delete some you don’t use first.`])
  assertPhotoSpace(photos, upload)
  return store.createPhoto(bakery.id, upload, nowIso(), membership.userId)
}

async function requireBakery(store: WorkspaceStore, bakeryId: string): Promise<Bakery> {
  const bakery = await store.getBakery(bakeryId)
  if (!bakery) throw new WorkspaceNotFoundError('Bakery profile was not found.')
  return bakery
}

function assertPhotoSpace(photos: readonly CatalogPhoto[], upload: CatalogPhotoUpload) {
  if (photos.reduce((total, { byteSize }) => total + byteSize, upload.bytes.byteLength) > MAX_PHOTO_TOTAL_BYTES) {
    throw new WorkspaceValidationError([`Your photos can take up to ${MAX_PHOTO_TOTAL_BYTES / 1_000_000} MB together. Delete some you don’t use first.`])
  }
}

async function requireLogoEditor(store: WorkspaceStore, actor: WorkspaceActor | null, bakeryId?: string) {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) throw new WorkspaceForbiddenError()
  assertMembershipAction(membership, membership.bakeryId, 'update-bakery')
  return { membership, bakery: await requireBakery(store, membership.bakeryId) }
}

// Takes the place of the picture the bakery had. It counts towards the space for photos, but not their number.
// The old one goes last, so a failure on the way leaves a spare photo in Photos and never a missing picture.
export async function saveBakeryLogo(store: WorkspaceStore, actor: WorkspaceActor | null, upload: CatalogPhotoUpload, bakeryId?: string): Promise<CatalogPhoto> {
  const { membership, bakery } = await requireLogoEditor(store, actor, bakeryId)
  assertPhotoSpace(libraryPhotos({ bakery, photos: await store.listPhotos(bakery.id) }), upload)
  const photo = await store.createPhoto(bakery.id, upload, nowIso(), membership.userId)
  await store.setBakeryLogo(bakery.id, photo.id, nowIso())
  if (bakery.logoId) await store.deletePhoto(bakery.id, bakery.logoId)
  return photo
}

export async function removeBakeryLogo(store: WorkspaceStore, actor: WorkspaceActor | null, bakeryId?: string): Promise<void> {
  const { bakery } = await requireLogoEditor(store, actor, bakeryId)
  if (!bakery.logoId) return
  await store.setBakeryLogo(bakery.id, '', nowIso())
  await store.deletePhoto(bakery.id, bakery.logoId)
}

async function requirePhotoEditor(store: WorkspaceStore, actor: WorkspaceActor | null, photoId: string, bakeryId?: string) {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) throw new WorkspaceForbiddenError()
  assertMembershipAction(membership, membership.bakeryId, 'add-photos')
  const photo = await store.getPhoto(photoId)
  if (!photo || photo.bakeryId !== membership.bakeryId) throw new WorkspaceNotFoundError('That photo was not found.')
  const users = { catalog: await store.listCatalog(photo.bakeryId), campaigns: await store.listCampaigns(photo.bakeryId) }
  if (!roleAllows(membership.role, 'write-catalog') && !employeeCanChangePhoto(photo, membership.userId, users)) {
    throw new WorkspaceForbiddenError('Ask an owner or manager to change this photo.')
  }
  if ((await requireBakery(store, photo.bakeryId)).logoId === photo.id) {
    throw new WorkspaceValidationError(['This is your bakery picture. Change it on the Bakery profile page.'])
  }
  return { photo, used: photoUses(photo.id, users) }
}

export async function describePhoto(store: WorkspaceStore, actor: WorkspaceActor | null, photoId: string, caption: string, bakeryId?: string): Promise<CatalogPhoto> {
  const { photo } = await requirePhotoEditor(store, actor, photoId, bakeryId)
  return store.updatePhotoCaption(photo.id, caption)
}

// A photo in use is kept, so a product or campaign never loses its picture by surprise.
export async function deletePhoto(store: WorkspaceStore, actor: WorkspaceActor | null, photoId: string, bakeryId?: string): Promise<void> {
  const { photo, used } = await requirePhotoEditor(store, actor, photoId, bakeryId)
  if (used.length) {
    const names = `${used.slice(0, 2).join(' and ')}${used.length > 2 ? ` and ${used.length - 2} more` : ''}`
    throw new WorkspaceValidationError([`This photo is used by ${names}. Choose another photo there first.`])
  }
  await store.deletePhoto(photo.bakeryId, photo.id)
}

export async function getCatalogPhotoForActor(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  photoId: string,
  bakeryId?: string
): Promise<{ photo: CatalogPhoto; bytes: Uint8Array }> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'read-catalog')
  const stored = await store.getPhotoBytes(photoId)
  if (!stored || stored.photo.bakeryId !== membership.bakeryId) {
    throw new WorkspaceNotFoundError('Catalog photo was not found.')
  }
  return stored
}

export async function importSalesCsv(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  sales: ParsedSale[],
  bakeryId?: string
): Promise<SalesRow[]> {
  const membership = await requireSalesImporter(store, actor, bakeryId)
  const [stored, locations] = await Promise.all([store.listSales(membership.bakeryId), store.listLocations(membership.bakeryId)])
  const only = onlyLocation(locations)
  const { rows } = planSales(membership.bakeryId, only ? sales.map((sale) => ({ ...sale, locationId: only })) : sales, stored, false, locations)
  return store.importSales(membership.bakeryId, rows, nowIso())
}

async function requireSalesImporter(store: WorkspaceStore, actor: WorkspaceActor | null, bakeryId?: string): Promise<Membership> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) throw new WorkspaceForbiddenError()
  return assertMembershipAction(membership, membership.bakeryId, 'import-sales')
}

async function prepareSalesImport(store: WorkspaceStore, actor: WorkspaceActor | null, input: SalesImportInput, bakeryId?: string) {
  const membership = await requireSalesImporter(store, actor, bakeryId)
  const bakery = await store.getBakery(membership.bakeryId)
  if (!bakery) throw new WorkspaceNotFoundError('Bakery profile was not found.')
  const today = calendarDateInTimeZone(new Date(), bakery.timezone)
  const [stored, locations] = await Promise.all([store.listSales(bakery.id), store.listLocations(bakery.id)])
  return { bakery, ...planSalesImport(bakery.id, input, stored, today, locations) }
}

export async function previewSalesImport(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: SalesImportInput,
  bakeryId?: string
): Promise<SalesImportPreview> {
  return (await prepareSalesImport(store, actor, input, bakeryId)).preview
}

// Saves only what the preview showed: any change to the file, the choices or the saved sales needs a new preview.
export async function confirmSalesImport(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: SalesImportInput,
  bakeryId?: string
): Promise<{ sales: SalesRow[]; skipped: number }> {
  const { bakery, preview, rows } = await prepareSalesImport(store, actor, input, bakeryId)
  if (!input.confirm) throw new WorkspaceValidationError(['Preview this file and confirm it before importing.'])
  if (!preview.ready || input.confirm !== preview.confirm) {
    throw new WorkspaceError(409, 'sales_preview_changed', 'The file or your saved sales changed since this preview. Check the new preview.')
  }
  if (!rows.length) throw new WorkspaceValidationError(['There are no new sales to import from this file.'])
  const sales = await store.importSales(bakery.id, rows, nowIso())
  return { sales, skipped: rows.length - sales.length }
}

// Says which location an earlier import was from.
export async function setSalesImportLocation(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: { importedAt: string; locationId: string },
  bakeryId?: string
): Promise<void> {
  const membership = await requireSalesImporter(store, actor, bakeryId)
  const [sales, locations] = await Promise.all([store.listSales(membership.bakeryId), store.listLocations(membership.bakeryId)])
  assertCanSetLocation(sales, locations, input.importedAt, input.locationId)
  await store.setSalesLocation(membership.bakeryId, input.importedAt, input.locationId)
}

export async function exportBakeryBackup(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  bakeryId?: string
): Promise<BakeryPrivacyExport> {
  const snapshot = await getWorkspaceSnapshot(store, actor, bakeryId)
  if (!snapshot) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(snapshot.membership, snapshot.bakery.id, 'export-bakery')
  const memberships = await store.listMembershipsByBakery(snapshot.bakery.id)
  const analyticsEvents = await store.listBakeryAnalyticsEvents(snapshot.bakery.id)
  return {
    exportedAt: nowIso(),
    retentionDays: ANALYTICS_RETENTION_DAYS,
    bakery: snapshot.bakery,
    membership: snapshot.membership,
    memberships,
    locations: snapshot.locations,
    campaigns: snapshot.campaigns,
    ideas: snapshot.ideas,
    reminderAnswers: snapshot.reminderAnswers,
    catalog: snapshot.catalog,
    photos: snapshot.photos,
    sales: snapshot.sales,
    requests: snapshot.requests,
    waitlists: snapshot.requests.filter((request) => request.status === 'waitlisted'),
    invoices: snapshot.invoices,
    deposits: snapshot.invoices.map((invoice) => ({
      invoiceId: invoice.id,
      requestId: invoice.requestId,
      customerName: invoice.customerName,
      depositPercent: invoice.depositPercent,
      depositDueCents: invoice.depositDueCents,
      depositRecordedCents: invoice.depositRecordedCents,
      balanceDueCents: invoice.balanceDueCents,
      status: invoice.status,
      updatedAt: invoice.updatedAt,
    })),
    ingredients: snapshot.ingredients,
    recipes: snapshot.recipes,
    inventoryEvents: snapshot.inventoryEvents,
    siteSettings: snapshot.bakery.storefront,
    ads: snapshot.bakery.ads ?? { metaPixelId: '', googleAdsId: '', googleConversionLabel: '' },
    adSpend: snapshot.adSpend,
    aiContext: snapshot.aiContext,
    analytics: {
      summary: summarizeBakeryAnalytics(analyticsEvents),
      events: analyticsEvents.map(toBakeryAnalyticsEventView),
    },
    usage: snapshot.usage,
    recommendations: snapshot.recommendations,
    report: snapshot.report,
  }
}

// Runs after every check and before anything is removed. Returns the names of connected
// services that did not confirm our access has ended.
type EndConnectedAccess = (bakeryId: string, userId: string) => Promise<string[]>

export async function deleteBakeryTenant(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: BakeryDeletionInput,
  bakeryId?: string,
  endConnectedAccess: EndConnectedAccess = async () => []
): Promise<BakeryDeletionResult> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'delete-bakery')
  const bakery = await store.getBakery(membership.bakeryId)
  if (!bakery) {
    throw new WorkspaceNotFoundError('Bakery profile was not found.')
  }
  if (input.confirm !== bakery.storefront.slug) {
    throw new WorkspaceValidationError(['Type the text shown on the page to confirm.'])
  }
  const accessNotEnded = await endConnectedAccess(bakery.id, user.userId)
  const deleted = await store.deleteBakeryTenant(bakery.id)
  return {
    deleted: true,
    bakeryId: bakery.id,
    membershipsRemoved: deleted.removedMemberships,
    accountsKept: true,
    accessNotEnded,
  }
}

async function prepareBakeryRestore(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: BakeryRestoreInput,
  bakeryId?: string
) {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(
    membership,
    membership.bakeryId,
    input.dryRun ? 'preview-restore-bakery' : 'restore-bakery'
  )
  const bakery = await store.getBakery(membership.bakeryId)
  if (!bakery) {
    throw new WorkspaceNotFoundError('Bakery profile was not found.')
  }
  if (!input.dryRun && input.confirm !== bakery.storefront.slug) {
    throw new WorkspaceValidationError(['Type the text shown on the page to confirm.'])
  }
  const photos = await store.listPhotos(bakery.id)
  const prepared = buildBakeryRestoreSnapshot(
    input.export,
    bakery.id,
    user.userId,
    membership.role,
    new Set(photos.map((photo) => photo.id))
  )
  const restoredSlug = prepared.snapshot.bakery.storefront.slug
  if (restoredSlug !== bakery.storefront.slug) {
    const clash = await store.findBakeryBySlug(restoredSlug)
    if (clash && clash.id !== bakery.id) {
      throw new WorkspaceValidationError(['This backup slug is already used by another bakery.'])
    }
  }
  return { bakery, membership, prepared }
}

export async function previewBakeryRestore(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: BakeryRestoreInput,
  bakeryId?: string
): Promise<BakeryRestorePreview> {
  const { prepared } = await prepareBakeryRestore(store, actor, { ...input, dryRun: true }, bakeryId)
  return prepared.preview
}

export async function restoreBakeryFromBackup(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: BakeryRestoreInput,
  bakeryId?: string,
  endConnectedAccess: EndConnectedAccess = async () => []
): Promise<BakeryRestoreResult> {
  const { bakery, membership, prepared } = await prepareBakeryRestore(store, actor, { ...input, dryRun: false }, bakeryId)
  // A backup holds no access keys, so connected accounts must be connected again.
  const accessNotEnded = await endConnectedAccess(bakery.id, membership.userId)
  await store.replaceBakeryTenant(bakery.id, prepared.snapshot)
  return {
    restored: true,
    bakeryId: bakery.id,
    slug: prepared.snapshot.bakery.storefront.slug,
    preview: { ...prepared.preview, dryRun: false },
    accessNotEnded,
  }
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T12:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function calendarDateInTimeZone(now: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now)
  } catch {
    return now.toISOString().slice(0, 10)
  }
}

function mergeRequestItems(items: Array<{ catalogItemId: string; quantity: number }>) {
  const merged = new Map<string, number>()
  for (const item of items) {
    merged.set(item.catalogItemId, (merged.get(item.catalogItemId) ?? 0) + item.quantity)
  }
  return [...merged.entries()].map(([catalogItemId, quantity]) => ({ catalogItemId, quantity }))
}

function requestFingerprint(input: Pick<ShopRequestInput, 'email' | 'preferredDate' | 'fulfillment' | 'locationId' | 'items'>): string {
  const items = mergeRequestItems(input.items)
    .map((item) => `${item.catalogItemId}:${item.quantity}`)
    .sort()
    .join('|')
  return `${input.email}|${input.preferredDate}|${input.fulfillment}|${input.locationId}|${items}`
}

function resolveRequestLocation(locations: Location[], locationId: string): Location {
  if (locationId) {
    const match = locations.find((location) => location.id === locationId)
    if (!match) {
      throw new WorkspaceValidationError(['Choose a bakery location for this request.'])
    }
    return match
  }
  if (locations.length === 1 && locations[0]) {
    return locations[0]
  }
  if (locations.length === 0) {
    throw new WorkspaceValidationError(['This bakery does not have a pickup or delivery location.'])
  }
  throw new WorkspaceValidationError(['Choose a bakery location for this request.'])
}

function publicCatalogForBakery(catalog: CatalogItem[], storefront: Bakery['storefront'], today: string) {
  const seasonalOpen = seasonalWindowIsOpen(storefront, today)
  return catalog
    .filter((item) => catalogItemIsPubliclyListed(item, seasonalOpen) && (!item.orderBy || today <= item.orderBy))
    .map(toPublicCatalogItem)
}

function publicStorefrontSettings(bakery: Bakery, today: string) {
  const { dailyItemLimits: _dailyItemLimits, ...publicSettings } = bakery.storefront
  return {
    ...publicSettings,
    headline: publicStorefrontHeadline(bakery.storefront, today),
  }
}

export async function getPublicShopAvailability(store: WorkspaceStore, slug: string, date: string, locationId: string, env: EnvMap = process.env): Promise<Record<string, number | null>> {
  const storefront = await getPublicStorefront(store, slug, env)
  if (!isCalendarDate(date) || !storefront.bakery.locations.some(location => location.id === locationId)) {
    throw new WorkspaceValidationError(['Choose a valid date and bakery location.'])
  }
  if (!storefront.bakery.storefront.showRemaining) return {}
  const bakery = await store.findBakeryBySlug(slug)
  if (!bakery) throw new WorkspaceValidationError(['Choose a valid bakery.'])
  const today = calendarDateInTimeZone(new Date(), bakery.timezone)
  if (date < today) throw new WorkspaceValidationError(['Choose a date that isn’t in the past.'])
  const [catalog, requests] = await Promise.all([store.listCatalog(bakery.id), store.listRequestsForDate(bakery.id, date)])
  const sharedRemaining = remainingDailyItems(requests, date, locationId, bakery.storefront.dailyItemLimits?.[locationId] ?? 0)
  return Object.fromEntries(storefront.catalog.map(publicItem => {
    const item = catalog.find(row => row.id === publicItem.id)
    if (!item) return [publicItem.id, null]
    const day = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][new Date(`${date}T12:00:00Z`).getUTCDay()]
    const unavailable = (item.availableFrom && date < item.availableFrom) || (item.availableUntil && date > item.availableUntil)
      || (item.availableWeekdays?.length && !item.availableWeekdays.includes(day as typeof item.availableWeekdays[number]))
      || date < addDays(today, Math.ceil(item.leadTimeHours / 24))
      || (bakery.storefront.earliestRequestDate && date < bakery.storefront.earliestRequestDate)
    if (unavailable) return [item.id, 0]
    const capacity = dailyCapacityForLocation(item, locationId)
    const ownRemaining = capacity ? Math.max(0, capacity - reservedQuantity(requests, item.id, date, locationId)) : null
    return [item.id, ownRemaining === null ? sharedRemaining : sharedRemaining === null ? ownRemaining : Math.min(ownRemaining, sharedRemaining)]
  }))
}

function assertPublicShopOpen(bakery: Bakery, today: string) {
  const state = shopLinkState(bakery.storefront, today)
  switch (state) {
    case 'open':
      return
    case 'not_yet_open':
    case 'expired':
      throw new WorkspaceExpiredError(expiredShopMessage(state))
    default: {
      const exhaustive: never = state
      return exhaustive
    }
  }
}

function assertPublicSiteOpen(bakery: Bakery, today: string) {
  const state = siteLinkState(bakery.storefront, today)
  switch (state) {
    case 'open':
      return
    case 'not_yet_open':
    case 'expired':
      throw new WorkspaceExpiredError(expiredSiteMessage(state))
    default: {
      const exhaustive: never = state
      return exhaustive
    }
  }
}

export async function getPublicStorefront(
  store: WorkspaceStore,
  slug: string,
  env: EnvMap = process.env
): Promise<PublicStorefront> {
  assertKillSwitchOpen('public-shop', env)
  const bakery = await store.findBakeryBySlug(slug)
  if (!bakery || !bakery.onboardingComplete || !bakery.storefront.enabled) {
    throw new WorkspaceNotFoundError('This bakery shop is not available.')
  }
  const today = calendarDateInTimeZone(new Date(), bakery.timezone)
  assertPublicShopOpen(bakery, today)
  const catalog = publicCatalogForBakery(await store.listCatalog(bakery.id), bakery.storefront, today)
  const locations = await store.listLocations(bakery.id)
  return {
    bakery: {
      name: bakery.name,
      timezone: bakery.timezone,
      branding: bakery.branding,
      hours: bakery.hours,
      locations: locations.map(toPublicLocation),
      ...(bakery.logoId && { logoId: bakery.logoId }),
      storefront: publicStorefrontSettings(bakery, today),
    },
    catalog,
  }
}

export async function getPublicBakerySite(
  store: WorkspaceStore,
  slug: string,
  env: EnvMap = process.env
): Promise<PublicBakerySite> {
  assertKillSwitchOpen('public-sites', env)
  const bakery = await store.findBakeryBySlug(slug)
  if (!bakery || !bakery.onboardingComplete || !bakery.storefront.siteEnabled) {
    throw new WorkspaceNotFoundError('This bakery site is not available.')
  }
  const today = calendarDateInTimeZone(new Date(), bakery.timezone)
  assertPublicSiteOpen(bakery, today)
  const catalog = publicCatalogForBakery(await store.listCatalog(bakery.id), bakery.storefront, today)
  const locations = await store.listLocations(bakery.id)
  const shopState = shopLinkState(bakery.storefront, today)
  return {
    bakery: {
      name: bakery.name,
      timezone: bakery.timezone,
      branding: bakery.branding,
      hours: bakery.hours,
      locations: locations.map((location) => ({ name: location.name, city: location.city, region: location.region })),
      ...(bakery.logoId && { logoId: bakery.logoId }),
      storefront: publicStorefrontSettings(bakery, today),
    },
    catalog,
    shopOpen: bakery.storefront.enabled && shopState === 'open',
  }
}

export async function getPublicBakerySitePhoto(
  store: WorkspaceStore,
  slug: string,
  photoId: string,
  env: EnvMap = process.env
): Promise<{ photo: CatalogPhoto; bytes: Uint8Array }> {
  const site = await getPublicBakerySite(store, slug, env)
  const bakery = await store.findBakeryBySlug(slug)
  if (!bakery) {
    throw new WorkspaceNotFoundError('This bakery site is not available.')
  }
  const listed = photoId === site.bakery.logoId || site.catalog.some((item) => item.photoId === photoId)
  if (!listed) {
    throw new WorkspaceNotFoundError('Catalog photo was not found.')
  }
  const stored = await store.getPhotoBytes(photoId)
  if (!stored || stored.photo.bakeryId !== bakery.id) {
    throw new WorkspaceNotFoundError('Catalog photo was not found.')
  }
  return stored
}

export async function getPublicStorefrontPhoto(
  store: WorkspaceStore,
  slug: string,
  photoId: string,
  env: EnvMap = process.env
): Promise<{ photo: CatalogPhoto; bytes: Uint8Array }> {
  const storefront = await getPublicStorefront(store, slug, env)
  const bakery = await store.findBakeryBySlug(slug)
  if (!bakery) {
    throw new WorkspaceNotFoundError('This bakery shop is not available.')
  }
  const listed = photoId === storefront.bakery.logoId || storefront.catalog.some((item) => item.photoId === photoId)
  if (!listed) {
    throw new WorkspaceNotFoundError('Catalog photo was not found.')
  }
  const stored = await store.getPhotoBytes(photoId)
  if (!stored || stored.photo.bakeryId !== bakery.id) {
    throw new WorkspaceNotFoundError('Catalog photo was not found.')
  }
  return stored
}

export async function updateStorefrontSettings(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: StorefrontInput,
  bakeryId?: string
) {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'update-storefront')
  const bakery = await store.getBakery(membership.bakeryId)
  if (!bakery) {
    throw new WorkspaceNotFoundError('Bakery profile was not found.')
  }
  if (input.pickupWindows || input.dailyItemLimits) {
    const locations = await store.listLocations(bakery.id)
    if ([...Object.keys(input.pickupWindows ?? {}), ...Object.keys(input.dailyItemLimits ?? {})].some(id => !locations.some(location => location.id === id))) {
      throw new WorkspaceValidationError(['Choose settings for a location belonging to this bakery.'])
    }
  }
  return store.updateStorefront(bakery.id, {
    ...bakery.storefront,
    ...input,
    shopAvailableFrom: input.shopAvailableFrom ?? bakery.storefront.shopAvailableFrom,
    shopAvailableUntil: input.shopAvailableUntil ?? bakery.storefront.shopAvailableUntil,
    seasonalStartsOn: input.seasonalStartsOn ?? bakery.storefront.seasonalStartsOn,
    seasonalEndsOn: input.seasonalEndsOn ?? bakery.storefront.seasonalEndsOn,
    seasonalHeadline: input.seasonalHeadline ?? bakery.storefront.seasonalHeadline,
    pickupWindows: input.pickupWindows ?? bakery.storefront.pickupWindows ?? {},
    dailyItemLimits: input.dailyItemLimits ?? bakery.storefront.dailyItemLimits ?? {},
    showRemaining: input.showRemaining ?? bakery.storefront.showRemaining ?? false,
    autoConfirmFixed: input.autoConfirmFixed ?? bakery.storefront.autoConfirmFixed ?? false,
    pickupReminders: input.pickupReminders ?? bakery.storefront.pickupReminders ?? false,
  }, nowIso())
}

export async function listShopRequests(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  bakeryId?: string
): Promise<ShopRequest[]> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'read-requests')
  return store.listRequests(membership.bakeryId)
}

export async function listLocationCapacities(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  bakeryId?: string
): Promise<LocationCapacityRow[]> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'read-catalog')
  const locations = await store.listLocations(membership.bakeryId)
  const catalog = await store.listCatalog(membership.bakeryId)
  return locationCapacityRows(catalog, locations)
}

export async function updateCatalogLocationCapacities(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  itemId: string,
  locationCapacities: Record<string, number>,
  bakeryId?: string
): Promise<CatalogItem> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'write-catalog')
  const item = await store.getCatalogItem(itemId)
  if (!item || item.bakeryId !== membership.bakeryId) {
    throw new WorkspaceNotFoundError('Catalog item was not found.')
  }
  const locations = await store.listLocations(membership.bakeryId)
  assertKnownLocationCapacities(locationCapacities, locations)
  const next = sanitizeLocationCapacities(
    { ...expandLocationCapacities(item, locations), ...locationCapacities },
    locations,
    item.dailyCapacity
  )
  return store.updateCatalogItem(item.id, { ...catalogInputOf(item), locationCapacities: next }, nowIso(), item)
}

export async function updateShopRequestStatus(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  requestId: string,
  status: RequestStatus,
  bakeryId?: string,
  expected?: ShopRequest
): Promise<ShopRequest> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  // Employees may only move a confirmed order to ready; assertRequestTransition checks where it came from.
  assertMembershipAction(membership, membership.bakeryId, status === 'ready' ? 'mark-orders-ready' : 'write-requests')
  const request = await store.getRequest(requestId)
  if (!request || request.bakeryId !== membership.bakeryId) {
    throw new WorkspaceNotFoundError('Shop request was not found.')
  }
  assertRequestTransition(request.status, status)
  if (request.status === 'waitlisted' && status === 'requested') {
    const catalog = await store.listCatalog(membership.bakeryId)
    const existing = await store.listRequestsForDate(membership.bakeryId, request.preferredDate)
    if (!requestFitsCapacity(catalog, existing, request)) {
      throw new WorkspaceValidationError(['That waitlisted request still does not fit remaining capacity.'])
    }
  }
  const updated = request.status === 'waitlisted' && status === 'requested'
    ? await store.promoteCapacityManagedRequest(expected ?? request, nowIso())
    : await store.updateRequestStatus(request.id, status, nowIso(), expected ?? request)
  if (status === 'confirmed') {
    await ensureInvoiceForRequest(store, membership.bakeryId, updated)
  }
  if (status === 'declined') {
    await voidInvoiceForRequest(store, updated.id)
    await promoteWaitlistedRequests(store, membership.bakeryId, updated.preferredDate)
  }
  if (status === 'completed') {
    const bakery = await store.getBakery(membership.bakeryId)
    await recordAnalyticsEvent(store, {
      bakeryId: membership.bakeryId,
      name: 'order_completed',
      path: bakery ? `/shop/${bakery.storefront.slug}` : '/workspace/shop',
      surface: 'workspace',
    })
  }
  return updated
}

export async function listInvoices(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  bakeryId?: string
): Promise<Invoice[]> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'read-invoices')
  return store.listInvoices(membership.bakeryId)
}

export async function recordInvoiceDeposit(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  invoiceId: string,
  amountCents: number,
  bakeryId?: string
): Promise<Invoice> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'write-invoices')
  const invoice = await store.getInvoice(invoiceId)
  if (!invoice || invoice.bakeryId !== membership.bakeryId) {
    throw new WorkspaceNotFoundError('Invoice was not found.')
  }
  if (invoice.status === 'void') {
    throw new WorkspaceValidationError(['A void invoice cannot record a deposit.'])
  }
  if (amountCents > invoice.balanceDueCents) {
    throw new WorkspaceValidationError(['Recorded amount cannot exceed the remaining balance.'])
  }
  return store.updateInvoice(applyRecordedDeposit(invoice, amountCents, nowIso()))
}

async function ensureInvoiceForRequest(store: WorkspaceStore, bakeryId: string, request: ShopRequest): Promise<void> {
  const existing = await store.getInvoiceByRequest(request.id)
  if (existing) return
  const bakery = await store.getBakery(bakeryId)
  if (!bakery) {
    throw new WorkspaceNotFoundError('Bakery profile was not found.')
  }
  await store.createInvoice(buildInvoiceFromRequest(bakery, request, nowIso(), randomUUID()))
}

async function voidInvoiceForRequest(store: WorkspaceStore, requestId: string): Promise<void> {
  const invoice = await store.getInvoiceByRequest(requestId)
  if (!invoice || invoice.status === 'void') return
  await store.updateInvoice({ ...invoice, status: 'void', updatedAt: nowIso() })
}

async function promoteWaitlistedRequests(store: WorkspaceStore, bakeryId: string, preferredDate: string): Promise<void> {
  const catalog = await store.listCatalog(bakeryId)
  for (const request of waitlistPromotions(catalog, await store.listRequestsForDate(bakeryId, preferredDate), preferredDate)) {
    try {
      await store.promoteCapacityManagedRequest(request, nowIso())
    } catch (error) {
      // Someone else changed this order first. Leave their change alone.
      if (!(error instanceof WorkspaceValidationError)) throw error
    }
  }
}

export async function getProductionList(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  date?: string,
  bakeryId?: string,
  locationId?: string
): Promise<ProductionList> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'read-requests')
  const bakery = await store.getBakery(membership.bakeryId)
  if (!bakery) {
    throw new WorkspaceNotFoundError('Bakery profile was not found.')
  }
  const locations = await store.listLocations(bakery.id)
  if (locationId && !locations.some((location) => location.id === locationId)) {
    throw new WorkspaceNotFoundError('Bakery location was not found.')
  }
  const productionDate = date ?? calendarDateInTimeZone(new Date(), bakery.timezone)
  const requests = await store.listRequests(bakery.id)
  const recipes = await store.listRecipes(bakery.id)
  const ingredients = await store.listIngredients(bakery.id)
  return buildProductionList(bakery, requests, productionDate, recipes, ingredients, locationId ?? '', locations)
}

function assertRequestTransition(from: RequestStatus, to: RequestStatus): void {
  const allowed = allowedNextStatuses(from)
  if (!allowed.includes(to)) {
    throw new WorkspaceValidationError([`A ${from} request cannot move to ${to}.`])
  }
}

function allowedNextStatuses(status: RequestStatus): RequestStatus[] {
  switch (status) {
    case 'waitlisted':
      return ['requested', 'declined']
    case 'requested':
      return ['confirmed', 'declined']
    case 'confirmed':
      return ['ready', 'declined']
    case 'ready':
      return ['completed']
    case 'completed':
    case 'declined':
      return []
    default: {
      const exhaustive: never = status
      return exhaustive
    }
  }
}

export async function createPublicShopRequest(
  store: WorkspaceStore,
  slug: string,
  input: ShopRequestInput,
  env: EnvMap = process.env
): Promise<ShopRequest> {
  assertKillSwitchOpen('public-shop', env)
  const bakery = await store.findBakeryBySlug(slug)
  if (!bakery || !bakery.onboardingComplete || !bakery.storefront.enabled) {
    throw new WorkspaceNotFoundError('This bakery shop is not available.')
  }
  const today = calendarDateInTimeZone(new Date(), bakery.timezone)
  assertPublicShopOpen(bakery, today)

  const locations = await store.listLocations(bakery.id)
  const location = resolveRequestLocation(locations, input.locationId)
  const catalog = await store.listCatalog(bakery.id)
  const existing = await store.listRequestsForDate(bakery.id, input.preferredDate)
  const issues: string[] = []
  const displayedPricesMatch = input.items.every(line => typeof line.expectedUnitPriceCents === 'number'
    && catalog.some(item => item.id === line.catalogItemId && item.priceCents === line.expectedUnitPriceCents))
  if (input.items.some(line => line.expectedUnitPriceCents != null && !catalog.some(item => item.id === line.catalogItemId && item.priceCents === line.expectedUnitPriceCents))) {
    issues.push('A product price changed. Reload the shop and review your request.')
  }
  const windows = bakery.storefront.pickupWindows?.[location.id] ?? []
  if (input.fulfillment === 'pickup' && windows.length && !windows.includes(input.pickupWindow || '')) {
    issues.push('Choose one of the pickup windows offered at this location.')
  }
  if (bakery.storefront.earliestRequestDate && input.preferredDate < bakery.storefront.earliestRequestDate) {
    issues.push(`Requests are open for ${bakery.storefront.earliestRequestDate} or later.`)
  }
  if (input.preferredDate < today) {
    issues.push('Choose a date that isn’t in the past.')
  }

  const requestedItems = mergeRequestItems(input.items)
  const seasonalOpen = seasonalWindowIsOpen(bakery.storefront, today)
  let waitlisted = false
  const items = requestedItems.map((requested) => {
    const item = catalog.find((entry) => entry.id === requested.catalogItemId)
    if (!item || !catalogItemIsPubliclyListed(item, seasonalOpen) || (item.orderBy && today > item.orderBy)) {
      issues.push('One of the requested items is not available in this shop.')
      return { catalogItemId: requested.catalogItemId, name: '', quantity: requested.quantity, unitPriceCents: 0, leadTimeHours: 0, dailyCapacity: 0, fulfillment: 'both' as const }
    }
    if (requested.quantity > 100) {
      issues.push(`${item.name} can be requested in quantities up to 100.`)
    }
    if (item.fulfillment !== 'both' && item.fulfillment !== input.fulfillment) {
      issues.push(`${item.name} is not available for that fulfillment type.`)
    }
    const leadDays = Math.ceil(item.leadTimeHours / 24)
    const earliest = addDays(today, leadDays)
    if (input.preferredDate < earliest) {
      issues.push(`${item.name} needs notice through ${earliest}.`)
    }
    if (item.availableFrom && input.preferredDate < item.availableFrom) issues.push(`${item.name} is available from ${item.availableFrom}.`)
    if (item.availableUntil && input.preferredDate > item.availableUntil) issues.push(`${item.name} is available through ${item.availableUntil}.`)
    if (item.availableWeekdays?.length) {
      const day = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][new Date(`${input.preferredDate}T12:00:00Z`).getUTCDay()]
      if (!item.availableWeekdays.includes(day as typeof item.availableWeekdays[number])) issues.push(`${item.name} is not offered on that day.`)
    }
    const capacity = dailyCapacityForLocation(item, location.id)
    const reserved = reservedQuantity(existing, item.id, input.preferredDate, location.id)
    if (capacity > 0 && reserved + requested.quantity > capacity) {
      waitlisted = true
    }
    return {
      catalogItemId: item.id,
      name: item.name,
      quantity: requested.quantity,
      unitPriceCents: item.priceCents,
      leadTimeHours: item.leadTimeHours,
      dailyCapacity: capacity,
      fulfillment: item.fulfillment,
    }
  })

  const fingerprint = requestFingerprint({ ...input, locationId: location.id, items: requestedItems })
  const duplicate = existing.some((request) => ['requested', 'waitlisted', 'confirmed', 'ready'].includes(request.status) && requestFingerprint({
    email: request.email,
    fulfillment: request.fulfillment,
    preferredDate: request.preferredDate,
    locationId: request.locationId || location.id,
    items: request.items.map((item) => ({ catalogItemId: item.catalogItemId, quantity: item.quantity })),
  }) === fingerprint)
  if (duplicate) {
    issues.push('A matching request is already on file. Contact the bakery to change it.')
  }
  if (waitlisted && input.allowWaitlist === false) {
    issues.push('This date is at capacity. Choose another date or opt in to the waitlist.')
  }

  if (issues.length > 0) {
    throw new WorkspaceValidationError(issues)
  }

  const estimatedSubtotalCents = items.reduce((total, item) => total + item.unitPriceCents * item.quantity, 0)
  const estimatedDeliveryFeeCents = input.fulfillment === 'local_delivery'
    ? (estimatedSubtotalCents >= bakery.storefront.freeDeliveryOverCents ? 0 : bakery.storefront.deliveryFeeCents)
    : 0
  const now = nowIso()
  const created = await store.createCapacityManagedRequest({
    id: randomUUID(),
    bakeryId: bakery.id,
    customerName: input.customerName,
    email: input.email,
    phone: input.phone,
    fulfillment: input.fulfillment,
    preferredDate: input.preferredDate,
    pickupWindow: input.fulfillment === 'pickup' ? input.pickupWindow || '' : '',
    locationId: location.id,
    locationName: locationLabel(location),
    notes: input.notes,
    items: items.map(({ catalogItemId, name, quantity, unitPriceCents }) => ({ catalogItemId, name, quantity, unitPriceCents })),
    estimatedSubtotalCents,
    estimatedDeliveryFeeCents,
    status: waitlisted ? 'waitlisted' : 'requested',
    createdAt: now,
    updatedAt: now,
  }, catalog, input.allowWaitlist !== false, displayedPricesMatch, bakery)
  await recordAnalyticsEvent(store, {
    bakeryId: bakery.id,
    name: 'order_started',
    path: `/shop/${slug}`,
    surface: 'shop',
  }).catch(() => undefined) // The request is already saved; analytics must not hide that fact.
  return created
}

async function requireInventoryMembership(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  action: WorkspaceAction,
  bakeryId?: string
) {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, action)
  return membership
}

export async function addIngredient(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: IngredientInput,
  bakeryId?: string
): Promise<Ingredient> {
  const membership = await requireInventoryMembership(store, actor, 'write-inventory', bakeryId)
  const existing = await store.listIngredients(membership.bakeryId)
  if (existing.some((ingredient) => ingredient.name.toLowerCase() === input.name.toLowerCase())) {
    throw new WorkspaceValidationError(['An ingredient with that name already exists.'])
  }
  return store.createIngredient(membership.bakeryId, input, nowIso())
}

export async function updateIngredient(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  ingredientId: string,
  input: IngredientInput,
  bakeryId?: string,
  expected?: Ingredient,
  correction: { from?: number; reason?: string } = {}
): Promise<{ ingredient: Ingredient; event: InventoryEvent | null }> {
  const membership = await requireInventoryMembership(store, actor, 'write-inventory', bakeryId)
  const ingredient = await store.getIngredient(ingredientId)
  if (!ingredient || ingredient.bakeryId !== membership.bakeryId) {
    throw new WorkspaceNotFoundError('Ingredient was not found.')
  }
  const existing = await store.listIngredients(membership.bakeryId)
  if (existing.some((entry) => entry.id !== ingredient.id && entry.name.toLowerCase() === input.name.toLowerCase())) {
    throw new WorkspaceValidationError(['An ingredient with that name already exists.'])
  }
  // The editor may have been open for a while. An untouched amount must not undo
  // purchases or waste recorded since, and a changed one must start from today's stock.
  const { from, reason } = correction
  const onHandQuantity = from === input.onHandQuantity ? ingredient.onHandQuantity : input.onHandQuantity
  const difference = onHandQuantity - ingredient.onHandQuantity
  if (difference && from !== undefined && from !== ingredient.onHandQuantity) {
    throw new WorkspaceValidationError([`Stock changed to ${ingredient.onHandQuantity} ${ingredient.unit} while you were editing. Reload and check the amount.`])
  }
  const now = nowIso()
  const bakery = difference ? await store.getBakery(membership.bakeryId) : null
  const event: InventoryEvent | null = difference ? {
    id: randomUUID(),
    bakeryId: membership.bakeryId,
    ingredientId: ingredient.id,
    ingredientName: input.name,
    kind: difference > 0 ? 'count_increase' : 'count_decrease',
    quantity: Math.abs(difference),
    costCents: null,
    occurredOn: calendarDateInTimeZone(new Date(), bakery?.timezone ?? 'UTC'),
    note: `From ${ingredient.onHandQuantity} ${ingredient.unit} to ${onHandQuantity} ${input.unit}. ${reason || 'Count correction'}`,
    createdAt: now,
  } : null
  const updated = await store.updateIngredient({
    ...ingredient,
    name: input.name,
    unit: input.unit,
    onHandQuantity,
    costPerUnitCents: input.costPerUnitCents ?? null,
    updatedAt: now,
  }, expected ?? ingredient, event ?? undefined)
  return { ingredient: updated, event }
}

export async function saveRecipe(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: RecipeInput,
  bakeryId?: string,
  options: { createOnly?: boolean; expected?: Recipe } = {}
): Promise<Recipe> {
  const membership = await requireInventoryMembership(store, actor, 'write-inventory', bakeryId)
  const catalogItem = await store.getCatalogItem(input.catalogItemId)
  if (!catalogItem || catalogItem.bakeryId !== membership.bakeryId) {
    throw new WorkspaceNotFoundError('Catalog item was not found.')
  }
  const bakeryIngredients = await store.listIngredients(membership.bakeryId)
  const merged = new Map<string, number>()
  for (const line of input.ingredients) {
    merged.set(line.ingredientId, (merged.get(line.ingredientId) ?? 0) + line.quantity)
  }
  const lines = [...merged.entries()].map(([ingredientId, quantity]) => {
    const ingredient = bakeryIngredients.find((entry) => entry.id === ingredientId)
    if (!ingredient) {
      throw new WorkspaceValidationError(['One of the recipe ingredients is not in this bakery inventory.'])
    }
    return {
      ingredientId: ingredient.id,
      name: ingredient.name,
      quantity,
      unit: ingredient.unit,
    }
  })
  const now = nowIso()
  const existing = await store.getRecipeByCatalogItem(membership.bakeryId, catalogItem.id)
  if (options.createOnly && existing) throw new WorkspaceValidationError(['This product already has a recipe.'])
  return store.saveRecipe({
    id: existing?.id ?? randomUUID(),
    bakeryId: membership.bakeryId,
    catalogItemId: catalogItem.id,
    catalogItemName: catalogItem.name,
    yieldQuantity: input.yieldQuantity,
    ingredients: lines,
    notes: input.notes,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  }, options)
}

async function recordInventoryEvent(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  kind: InventoryEvent['kind'],
  input: InventoryEventInput,
  bakeryId?: string,
  expected?: Ingredient
): Promise<{ ingredient: Ingredient; event: InventoryEvent }> {
  // The caller fixes the kind; input.kind is never used, so waste access can't record anything else.
  const membership = await requireInventoryMembership(store, actor, kind === 'waste' ? 'record-waste' : 'write-inventory', bakeryId)
  const ingredient = await store.getIngredient(input.ingredientId)
  if (!ingredient || ingredient.bakeryId !== membership.bakeryId) {
    throw new WorkspaceNotFoundError('Ingredient was not found.')
  }
  if (applyInventoryDelta(ingredient.onHandQuantity, kind, input.quantity) < 0) {
    throw new WorkspaceValidationError(['Waste quantity cannot exceed the amount on hand.'])
  }
  const event: InventoryEvent = {
    id: randomUUID(),
    bakeryId: membership.bakeryId,
    ingredientId: ingredient.id,
    ingredientName: ingredient.name,
    kind,
    quantity: input.quantity,
    costCents: kind === 'purchase' ? (input.costCents ?? null) : null,
    occurredOn: input.occurredOn,
    note: input.note,
    createdAt: nowIso(),
  }
  return { ingredient: await store.recordInventoryEvent(event, expected), event }
}

export async function recordIngredientPurchase(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: InventoryEventInput,
  bakeryId?: string,
  expected?: Ingredient
) {
  return recordInventoryEvent(store, actor, 'purchase', input, bakeryId, expected)
}

export async function recordIngredientWaste(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: InventoryEventInput,
  bakeryId?: string,
  expected?: Ingredient
) {
  return recordInventoryEvent(store, actor, 'waste', input, bakeryId, expected)
}

export async function updateBakerySiteSettings(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: BakerySiteInput,
  bakeryId?: string
) {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'update-storefront')
  const bakery = await store.getBakery(membership.bakeryId)
  if (!bakery) {
    throw new WorkspaceNotFoundError('Bakery profile was not found.')
  }
  return store.updateStorefront(bakery.id, {
    ...bakery.storefront,
    siteEnabled: input.siteEnabled,
    about: input.about,
    siteAvailableFrom: input.siteAvailableFrom ?? bakery.storefront.siteAvailableFrom,
    siteAvailableUntil: input.siteAvailableUntil ?? bakery.storefront.siteAvailableUntil,
  }, nowIso())
}

export async function previewWebsiteImport(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: WebsiteImportInput,
  bakeryId?: string,
  env: EnvMap = process.env,
  readPage?: WebsitePageReader
): Promise<WebsiteImportPreview> {
  assertKillSwitchOpen('website-import', env)
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'update-storefront')
  if (input.html.trim()) {
    return parseWebsiteHtml(input.html, input.url)
  }
  // Reading needs the server's network code, which the public demo must not bundle, so the routes pass it in.
  if (!readPage) {
    throw new WorkspaceValidationError(['Paste the page’s HTML to import it here.'])
  }
  const fetched = await readPage(parsePublicWebsiteUrl(input.url), { userId: user.userId, bakeryId: membership.bakeryId })
  return parseWebsiteHtml(fetched.html, fetched.sourceUrl)
}

export async function applyWebsiteImport(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: WebsiteImportInput,
  bakeryId?: string,
  env: EnvMap = process.env,
  readPage?: WebsitePageReader
): Promise<{ bakeryName: string; createdItems: string[]; skippedItems: string[]; preview: WebsiteImportPreview }> {
  const preview = await previewWebsiteImport(store, actor, input, bakeryId, env, readPage)
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'update-storefront')
  assertMembershipAction(membership, membership.bakeryId, 'write-catalog')
  const bakery = await store.getBakery(membership.bakeryId)
  if (!bakery) {
    throw new WorkspaceNotFoundError('Bakery profile was not found.')
  }
  await store.updateStorefront(bakery.id, {
    ...bakery.storefront,
    headline: preview.name || bakery.storefront.headline,
    intro: preview.intro || bakery.storefront.intro,
    about: preview.intro || bakery.storefront.about,
    importedFromUrl: preview.sourceUrl,
  }, nowIso())

  const catalog = await store.listCatalog(bakery.id)
  const existingNames = new Set(catalog.map((item) => item.name.toLowerCase()))
  const createdItems: string[] = []
  const skippedItems: string[] = []
  for (const cue of preview.menuCues) {
    if (existingNames.has(cue.name.toLowerCase())) {
      skippedItems.push(cue.name)
      continue
    }
    await store.createCatalogItem(bakery.id, await catalogInputForBakery(store, bakery.id, {
      name: cue.name,
      priceCents: cue.priceCents ?? 0,
      photoUrl: '',
      photoId: '',
      dailyCapacity: 12,
      leadTimeHours: bakery.defaultLeadTimeHours,
      description: cue.description,
      category: 'Imported',
      priceNote: cue.priceCents == null ? 'Confirm this imported price before listing.' : 'Imported price cue. Confirm before relying on it.',
      listedOnShop: cue.priceCents != null,
    }), nowIso())
    existingNames.add(cue.name.toLowerCase())
    createdItems.push(cue.name)
  }
  return { bakeryName: bakery.name, createdItems, skippedItems, preview }
}

export async function recordPublicAnalyticsEvent(
  store: WorkspaceStore,
  input: AnalyticsEventInput,
  actor: WorkspaceActor | null,
  env: EnvMap = process.env
): Promise<void> {
  assertKillSwitchOpen('analytics-intake', env)
  switch (input.name) {
    case 'page_view':
      break
    case 'signup':
    case 'onboarding_complete':
    case 'campaign_draft_saved':
    case 'order_started':
    case 'order_completed':
    case 'early_access_requested':
      throw new WorkspaceValidationError(['That event is recorded by DoughForge, not by public intake.'])
    default: {
      const exhaustive: never = input.name
      return exhaustive
    }
  }

  let bakeryId: string | null = null
  if (input.slug) {
    const bakery = await store.findBakeryBySlug(input.slug)
    if (bakery?.onboardingComplete) {
      bakeryId = bakery.id
    }
  } else if (actor?.userId) {
    const membership = await resolveMembership(store, actor.userId)
    bakeryId = membership?.bakeryId ?? null
  }

  await recordAnalyticsEvent(store, {
    bakeryId,
    name: input.name,
    path: input.path,
    surface: input.surface,
    visit: input.visit,
  })
}

export async function recordSignupAnalyticsEvent(store: WorkspaceStore): Promise<void> {
  await recordAnalyticsEvent(store, {
    bakeryId: null,
    name: 'signup',
    path: '/sign-up',
    surface: 'doughforge',
  })
}

export async function recordEarlyAccessAnalyticsEvent(store: WorkspaceStore): Promise<void> {
  await recordAnalyticsEvent(store, { bakeryId: null, name: 'early_access_requested', path: '/api/early-access', surface: 'doughforge' })
}

export async function listBakeryAnalytics(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  bakeryId?: string
): Promise<BakeryAnalyticsSummary> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'read-analytics')
  return summarizeBakeryAnalytics(await store.listBakeryAnalyticsEvents(membership.bakeryId))
}

export async function getBakeryReport(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  bakeryId?: string
): Promise<LocalBakeryReport> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'read-reports')
  const snapshot = await buildSnapshot(store, membership)
  return snapshot.report
}

export async function getBakerySupportView(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  health: WorkspaceHealth,
  bakeryId?: string,
  env: EnvMap = process.env
): Promise<BakerySupportView> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'read-support')
  const snapshot = await buildSnapshot(store, membership)
  return buildBakerySupportView({
    bakery: snapshot.bakery,
    membership: snapshot.membership,
    usage: snapshot.usage,
    requests: snapshot.requests,
    health,
    today: calendarDateInTimeZone(new Date(), snapshot.bakery.timezone),
    env,
  })
}

export async function getBakeryAdsSettings(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  bakeryId?: string
): Promise<BakeryAdsSettings> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'read-ads')
  const bakery = await store.getBakery(membership.bakeryId)
  if (!bakery) {
    throw new WorkspaceNotFoundError('Bakery profile was not found.')
  }
  return bakery.ads ?? { metaPixelId: '', googleAdsId: '', googleConversionLabel: '' }
}

export async function updateBakeryAdsSettings(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: BakeryAdsSettings,
  bakeryId?: string
): Promise<Bakery> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'write-ads')
  return store.updateBakeryAds(membership.bakeryId, input, nowIso())
}

export async function listBakeryAdSpend(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  bakeryId?: string
): Promise<AdSpendRecord[]> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'read-ads')
  return store.listAdSpend(membership.bakeryId)
}

export async function recordBakeryAdSpend(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: AdSpendInput,
  bakeryId?: string
): Promise<AdSpendRecord> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'write-ads')
  return store.createAdSpend({
    id: randomUUID(),
    bakeryId: membership.bakeryId,
    amountCents: input.amountCents,
    spentOn: input.spentOn,
    platform: input.platform,
    note: input.note,
    createdAt: nowIso(),
  })
}

export async function getPublicBakeryAdsTags(
  store: WorkspaceStore,
  slug: string,
  surface: 'shop' | 'site',
  env: EnvMap = process.env
): Promise<PublicBakeryAdsTags> {
  const empty = { metaPixelId: '', googleAdsId: '', googleConversionLabel: '' }
  try {
    switch (surface) {
      case 'shop':
        await getPublicStorefront(store, slug, env)
        break
      case 'site':
        await getPublicBakerySite(store, slug, env)
        break
      default: {
        const exhaustive: never = surface
        return exhaustive
      }
    }
  } catch (error) {
    if (error instanceof WorkspaceError) return empty
    throw error
  }
  const bakery = await store.findBakeryBySlug(slug)
  if (!bakery) return empty
  return sanitizeBakeryAds(bakery.ads)
}

export async function getBakeryAiContextPack(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  bakeryId?: string
): Promise<AiContextPack> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'read-ai-context')
  return buildAiContextPack(await store.listAiContextImports(membership.bakeryId))
}

export async function previewAiContextImport(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: AiContextImportInput,
  bakeryId?: string,
  env: EnvMap = process.env
): Promise<AiContextPreview> {
  assertKillSwitchOpen('ai-context-import', env)
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'write-ai-context')
  return previewAiContextFromInput(input)
}

export async function applyAiContextImport(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: AiContextImportInput,
  bakeryId?: string,
  env: EnvMap = process.env
): Promise<{
  preview: AiContextPreview
  pack: AiContextPack
  createdItems: string[]
  createdIngredients: string[]
  skippedItems: string[]
}> {
  const preview = await previewAiContextImport(store, actor, input, bakeryId, env)
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'write-ai-context')
  assertMembershipAction(membership, membership.bakeryId, 'write-catalog')
  assertMembershipAction(membership, membership.bakeryId, 'write-inventory')
  const bakery = await store.getBakery(membership.bakeryId)
  if (!bakery) {
    throw new WorkspaceNotFoundError('Bakery profile was not found.')
  }

  const catalog = await store.listCatalog(bakery.id)
  const existingItems = new Set(catalog.map((item) => item.name.toLowerCase()))
  const createdItems: string[] = []
  const skippedItems: string[] = []
  for (const cue of preview.cues.filter((entry) => entry.kind === 'catalog')) {
    if (existingItems.has(cue.name.toLowerCase())) {
      skippedItems.push(cue.name)
      continue
    }
    await store.createCatalogItem(bakery.id, await catalogInputForBakery(store, bakery.id, {
      name: cue.name,
      priceCents: cue.priceCents ?? 0,
      photoUrl: '',
      photoId: '',
      dailyCapacity: 12,
      leadTimeHours: bakery.defaultLeadTimeHours,
      description: cue.detail,
      category: 'Imported',
      priceNote: cue.priceCents == null ? 'Confirm this imported price before listing.' : 'Imported price cue. Confirm before relying on it.',
      listedOnShop: false,
    }), nowIso())
    existingItems.add(cue.name.toLowerCase())
    createdItems.push(cue.name)
  }

  const ingredients = await store.listIngredients(bakery.id)
  const existingIngredients = new Set(ingredients.map((ingredient) => ingredient.name.toLowerCase()))
  const createdIngredients: string[] = []
  for (const cue of preview.cues.filter((entry) => entry.kind === 'ingredient')) {
    if (existingIngredients.has(cue.name.toLowerCase())) continue
    await store.createIngredient(bakery.id, {
      name: cue.name,
      unit: 'g',
      onHandQuantity: 0,
    }, nowIso())
    existingIngredients.add(cue.name.toLowerCase())
    createdIngredients.push(cue.name)
  }

  const record: AiContextImportRecord = {
    id: randomUUID(),
    bakeryId: bakery.id,
    provider: preview.provider,
    conversationCount: preview.conversationCount,
    messageCount: preview.messageCount,
    conversations: preview.conversations,
    cues: preview.cues,
    notes: preview.notes,
    importedAt: nowIso(),
  }
  await store.saveAiContextImport(record)
  return {
    preview,
    pack: buildAiContextPack(await store.listAiContextImports(bakery.id)),
    createdItems,
    createdIngredients,
    skippedItems,
  }
}

export { emptyUsage }
