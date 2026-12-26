import { randomUUID } from 'crypto'
import {
  WorkspaceAuthError,
  WorkspaceForbiddenError,
  WorkspaceNotFoundError,
  WorkspaceValidationError,
} from '@/lib/workspace/errors'
import { assertMembershipAction } from '@/lib/workspace/authorization'
import { KAY_AND_ROSE_SAMPLE_CATALOG } from '@/lib/workspace/pilotFixture'
import { toPublicCatalogItem } from '@/lib/workspace/profile'
import { buildLocalRecommendations } from '@/lib/workspace/recommendations'
import { buildMarketingDrafts, formatCampaignDetail } from '@/lib/workspace/marketingDrafts'
import { buildProductionList } from '@/lib/workspace/productionList'
import { requestFitsCapacity, reservedQuantity } from '@/lib/workspace/capacity'
import { applyRecordedDeposit, buildInvoiceFromRequest } from '@/lib/workspace/invoices'
import { fetchPublicWebsiteHtml, parseWebsiteHtml } from '@/lib/workspace/websiteImport'
import type { WorkspaceStore } from '@/lib/workspace/store'
import { emptyUsage, snapshotUsageJson, usageFromSnapshotParts } from '@/lib/workspace/usage'
import type {
  Campaign,
  CampaignDraftInput,
  CatalogItem,
  CatalogItemInput,
  CatalogPhoto,
  BakerySiteInput,
  CatalogPhotoUpload,
  GeneratedCampaignDraft,
  Ingredient,
  IngredientInput,
  InventoryEvent,
  InventoryEventInput,
  Invoice,
  MarketingDraftInput,
  Membership,
  OnboardingInput,
  ProductionList,
  PublicBakerySite,
  PublicStorefront,
  Recipe,
  RecipeInput,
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

async function resolveMembership(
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

async function requireBakeryPhoto(store: WorkspaceStore, bakeryId: string, photoId: string) {
  if (!photoId) return
  const photo = await store.getPhoto(photoId)
  if (!photo || photo.bakeryId !== bakeryId) {
    throw new WorkspaceNotFoundError('Catalog photo was not found.')
  }
}

async function buildSnapshot(store: WorkspaceStore, membership: Membership): Promise<WorkspaceSnapshot> {
  const bakery = await store.getBakery(membership.bakeryId)
  if (!bakery) {
    throw new WorkspaceNotFoundError('Bakery profile was not found.')
  }

  const catalog = await store.listCatalog(bakery.id)
  const campaigns = await store.listCampaigns(bakery.id)
  const sales = await store.listSales(bakery.id)
  const photos = await store.listPhotos(bakery.id)
  const locations = await store.listLocations(bakery.id)
  const requests = await store.listRequests(bakery.id)
  const invoices = await store.listInvoices(bakery.id)
  const ingredients = await store.listIngredients(bakery.id)
  const recipes = await store.listRecipes(bakery.id)
  const inventoryEvents = await store.listInventoryEvents(bakery.id)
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
    catalog,
    sales,
    photos,
    requests,
    invoices,
    ingredients,
    recipes,
    inventoryEvents,
    usage,
    recommendations: buildLocalRecommendations(bakery, catalog, sales),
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

async function seedSampleCatalogIfEmpty(store: WorkspaceStore, bakeryId: string, now: string) {
  const existing = await store.listCatalog(bakeryId)
  if (existing.length > 0) return
  for (const item of KAY_AND_ROSE_SAMPLE_CATALOG) {
    await store.createCatalogItem(bakeryId, item, now)
  }
}

export async function completeOnboarding(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: OnboardingInput,
  options: { seedSampleCatalog?: boolean } = {}
): Promise<WorkspaceSnapshot> {
  const user = requireActor(actor)
  const existing = await store.findMembershipsByUser(user.userId)
  const now = nowIso()

  if (existing.length === 0) {
    const created = await store.createBakeryWithOwner(user.userId, input, now)
    if (options.seedSampleCatalog) {
      await seedSampleCatalogIfEmpty(store, created.bakery.id, now)
    }
    return buildSnapshot(store, created.membership)
  }

  const membership = existing[0]
  assertMembershipAction(membership, membership.bakeryId, 'update-bakery')
  await store.updateBakery(membership.bakeryId, input, now)
  if (options.seedSampleCatalog) {
    await seedSampleCatalogIfEmpty(store, membership.bakeryId, now)
  }
  return buildSnapshot(store, membership)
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
  if (!options.campaignId) {
    return store.createCampaign(membership.bakeryId, user.userId, input.title, input.detail, now)
  }

  const campaign = await store.getCampaign(options.campaignId)
  if (!campaign || campaign.bakeryId !== membership.bakeryId) {
    throw new WorkspaceNotFoundError('Campaign draft was not found.')
  }
  return store.updateCampaign(campaign.id, input.title, input.detail, now)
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
  const drafts = buildMarketingDrafts({
    bakery,
    locations,
    item,
    recommendation,
    ownerNote: input.ownerNote,
  })
  const campaign = await store.createCampaign(
    membership.bakeryId,
    user.userId,
    item.name,
    formatCampaignDetail({
      channels: drafts.channels,
      photoNote: drafts.photoNote,
      planningNote: drafts.planningNote,
      ownerNote: input.ownerNote,
      costNote: drafts.costNote,
    }),
    nowIso()
  )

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
  return store.createCatalogItem(membership.bakeryId, input, nowIso())
}

export async function updateCatalogItem(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  itemId: string,
  input: CatalogItemInput,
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
  await requireBakeryPhoto(store, membership.bakeryId, input.photoId)
  return store.updateCatalogItem(item.id, {
    ...input,
    costCents: input.costCents === undefined ? item.costCents : input.costCents,
  }, nowIso())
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
  assertMembershipAction(membership, membership.bakeryId, 'write-catalog')
  return store.createPhoto(membership.bakeryId, upload, nowIso())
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
  rows: Array<Omit<SalesRow, 'id' | 'bakeryId' | 'importedAt'>>,
  bakeryId?: string
): Promise<SalesRow[]> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'import-sales')
  return store.importSales(membership.bakeryId, rows, nowIso())
}

export async function exportBakeryBackup(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  bakeryId?: string
): Promise<WorkspaceSnapshot> {
  const snapshot = await getWorkspaceSnapshot(store, actor, bakeryId)
  if (!snapshot) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(snapshot.membership, snapshot.bakery.id, 'export-bakery')
  return snapshot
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

function requestFingerprint(input: ShopRequestInput): string {
  const items = mergeRequestItems(input.items)
    .map((item) => `${item.catalogItemId}:${item.quantity}`)
    .sort()
    .join('|')
  return `${input.email}|${input.preferredDate}|${input.fulfillment}|${items}`
}

export async function getPublicStorefront(store: WorkspaceStore, slug: string): Promise<PublicStorefront> {
  const bakery = await store.findBakeryBySlug(slug)
  if (!bakery || !bakery.onboardingComplete || !bakery.storefront.enabled) {
    throw new WorkspaceNotFoundError('This bakery shop is not available.')
  }
  const catalog = (await store.listCatalog(bakery.id)).filter((item) => item.listedOnShop).map(toPublicCatalogItem)
  const locations = await store.listLocations(bakery.id)
  return {
    bakery: {
      name: bakery.name,
      timezone: bakery.timezone,
      branding: bakery.branding,
      hours: bakery.hours,
      locations: locations.map((location) => ({ name: location.name, city: location.city, region: location.region })),
      storefront: bakery.storefront,
    },
    catalog,
  }
}

export async function getPublicBakerySite(store: WorkspaceStore, slug: string): Promise<PublicBakerySite> {
  const bakery = await store.findBakeryBySlug(slug)
  if (!bakery || !bakery.onboardingComplete || !bakery.storefront.siteEnabled) {
    throw new WorkspaceNotFoundError('This bakery site is not available.')
  }
  const catalog = (await store.listCatalog(bakery.id)).filter((item) => item.listedOnShop).map(toPublicCatalogItem)
  const locations = await store.listLocations(bakery.id)
  return {
    bakery: {
      name: bakery.name,
      timezone: bakery.timezone,
      branding: bakery.branding,
      hours: bakery.hours,
      locations: locations.map((location) => ({ name: location.name, city: location.city, region: location.region })),
      storefront: bakery.storefront,
    },
    catalog,
    shopOpen: bakery.storefront.enabled,
  }
}

export async function getPublicBakerySitePhoto(
  store: WorkspaceStore,
  slug: string,
  photoId: string
): Promise<{ photo: CatalogPhoto; bytes: Uint8Array }> {
  const site = await getPublicBakerySite(store, slug)
  const bakery = await store.findBakeryBySlug(slug)
  if (!bakery) {
    throw new WorkspaceNotFoundError('This bakery site is not available.')
  }
  const listed = site.catalog.some((item) => item.photoId === photoId)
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
  photoId: string
): Promise<{ photo: CatalogPhoto; bytes: Uint8Array }> {
  const storefront = await getPublicStorefront(store, slug)
  const bakery = await store.findBakeryBySlug(slug)
  if (!bakery) {
    throw new WorkspaceNotFoundError('This bakery shop is not available.')
  }
  const listed = storefront.catalog.some((item) => item.photoId === photoId)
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
  return store.updateStorefront(bakery.id, { ...bakery.storefront, ...input }, nowIso())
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

export async function updateShopRequestStatus(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  requestId: string,
  status: RequestStatus,
  bakeryId?: string
): Promise<ShopRequest> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'write-requests')
  const request = await store.getRequest(requestId)
  if (!request || request.bakeryId !== membership.bakeryId) {
    throw new WorkspaceNotFoundError('Shop request was not found.')
  }
  assertRequestTransition(request.status, status)
  if (request.status === 'waitlisted' && status === 'requested') {
    const catalog = await store.listCatalog(membership.bakeryId)
    const existing = await store.listRequests(membership.bakeryId)
    if (!requestFitsCapacity(catalog, existing, request)) {
      throw new WorkspaceValidationError(['That waitlisted request still does not fit remaining capacity.'])
    }
  }
  const updated = await store.updateRequestStatus(request.id, status, nowIso())
  if (status === 'confirmed') {
    await ensureInvoiceForRequest(store, membership.bakeryId, updated)
  }
  if (status === 'declined') {
    await voidInvoiceForRequest(store, updated.id)
    await promoteWaitlistedRequests(store, membership.bakeryId, updated.preferredDate)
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
  const requests = await store.listRequests(bakeryId)
  const waiting = requests
    .filter((request) => request.status === 'waitlisted' && request.preferredDate === preferredDate)
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
  for (const request of waiting) {
    const latest = await store.listRequests(bakeryId)
    if (requestFitsCapacity(catalog, latest, request)) {
      await store.updateRequestStatus(request.id, 'requested', nowIso())
    }
  }
}

export async function getProductionList(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  date?: string,
  bakeryId?: string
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
  const productionDate = date ?? calendarDateInTimeZone(new Date(), bakery.timezone)
  const requests = await store.listRequests(bakery.id)
  const recipes = await store.listRecipes(bakery.id)
  const ingredients = await store.listIngredients(bakery.id)
  return buildProductionList(bakery, requests, productionDate, recipes, ingredients)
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
  input: ShopRequestInput
): Promise<ShopRequest> {
  const bakery = await store.findBakeryBySlug(slug)
  if (!bakery || !bakery.onboardingComplete || !bakery.storefront.enabled) {
    throw new WorkspaceNotFoundError('This bakery shop is not available.')
  }

  const catalog = await store.listCatalog(bakery.id)
  const existing = await store.listRequests(bakery.id)
  const issues: string[] = []
  const today = calendarDateInTimeZone(new Date(), bakery.timezone)
  if (bakery.storefront.earliestRequestDate && input.preferredDate < bakery.storefront.earliestRequestDate) {
    issues.push(`Requests are open for ${bakery.storefront.earliestRequestDate} or later.`)
  }
  if (input.preferredDate < today) {
    issues.push('preferredDate cannot be in the past.')
  }

  const requestedItems = mergeRequestItems(input.items)
  let waitlisted = false
  const items = requestedItems.map((requested) => {
    const item = catalog.find((entry) => entry.id === requested.catalogItemId)
    if (!item || !item.listedOnShop) {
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
    const reserved = reservedQuantity(existing, item.id, input.preferredDate)
    if (item.dailyCapacity > 0 && reserved + requested.quantity > item.dailyCapacity) {
      waitlisted = true
    }
    return {
      catalogItemId: item.id,
      name: item.name,
      quantity: requested.quantity,
      unitPriceCents: item.priceCents,
      leadTimeHours: item.leadTimeHours,
      dailyCapacity: item.dailyCapacity,
      fulfillment: item.fulfillment,
    }
  })

  const fingerprint = requestFingerprint({ ...input, items: requestedItems })
  const duplicate = existing.some((request) => (request.status === 'requested' || request.status === 'waitlisted') && requestFingerprint({
    customerName: request.customerName,
    email: request.email,
    phone: request.phone,
    fulfillment: request.fulfillment,
    preferredDate: request.preferredDate,
    notes: request.notes,
    items: request.items.map((item) => ({ catalogItemId: item.catalogItemId, quantity: item.quantity })),
  }) === fingerprint)
  if (duplicate) {
    issues.push('A matching request is already waiting for confirmation.')
  }

  if (issues.length > 0) {
    throw new WorkspaceValidationError(issues)
  }

  const estimatedSubtotalCents = items.reduce((total, item) => total + item.unitPriceCents * item.quantity, 0)
  const estimatedDeliveryFeeCents = input.fulfillment === 'local_delivery'
    ? (estimatedSubtotalCents >= bakery.storefront.freeDeliveryOverCents ? 0 : bakery.storefront.deliveryFeeCents)
    : 0
  const now = nowIso()
  return store.createRequest({
    id: randomUUID(),
    bakeryId: bakery.id,
    customerName: input.customerName,
    email: input.email,
    phone: input.phone,
    fulfillment: input.fulfillment,
    preferredDate: input.preferredDate,
    notes: input.notes,
    items: items.map(({ catalogItemId, name, quantity, unitPriceCents }) => ({ catalogItemId, name, quantity, unitPriceCents })),
    estimatedSubtotalCents,
    estimatedDeliveryFeeCents,
    status: waitlisted ? 'waitlisted' : 'requested',
    createdAt: now,
    updatedAt: now,
  })
}

async function requireInventoryMembership(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  action: 'read-inventory' | 'write-inventory',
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
  bakeryId?: string
): Promise<Ingredient> {
  const membership = await requireInventoryMembership(store, actor, 'write-inventory', bakeryId)
  const ingredient = await store.getIngredient(ingredientId)
  if (!ingredient || ingredient.bakeryId !== membership.bakeryId) {
    throw new WorkspaceNotFoundError('Ingredient was not found.')
  }
  const existing = await store.listIngredients(membership.bakeryId)
  if (existing.some((entry) => entry.id !== ingredient.id && entry.name.toLowerCase() === input.name.toLowerCase())) {
    throw new WorkspaceValidationError(['An ingredient with that name already exists.'])
  }
  return store.updateIngredient({
    ...ingredient,
    name: input.name,
    unit: input.unit,
    onHandQuantity: input.onHandQuantity,
    costPerUnitCents: input.costPerUnitCents ?? null,
    updatedAt: nowIso(),
  })
}

export async function saveRecipe(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: RecipeInput,
  bakeryId?: string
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
  })
}

async function recordInventoryEvent(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  kind: InventoryEvent['kind'],
  input: InventoryEventInput,
  bakeryId?: string
): Promise<{ ingredient: Ingredient; event: InventoryEvent }> {
  const membership = await requireInventoryMembership(store, actor, 'write-inventory', bakeryId)
  const ingredient = await store.getIngredient(input.ingredientId)
  if (!ingredient || ingredient.bakeryId !== membership.bakeryId) {
    throw new WorkspaceNotFoundError('Ingredient was not found.')
  }
  let onHandQuantity = ingredient.onHandQuantity
  switch (kind) {
    case 'purchase':
      onHandQuantity += input.quantity
      break
    case 'waste':
      if (input.quantity > ingredient.onHandQuantity) {
        throw new WorkspaceValidationError(['Waste quantity cannot exceed the amount on hand.'])
      }
      onHandQuantity -= input.quantity
      break
    default: {
      const exhaustive: never = kind
      return exhaustive
    }
  }
  const now = nowIso()
  const updated = await store.updateIngredient({ ...ingredient, onHandQuantity, updatedAt: now })
  const event = await store.createInventoryEvent({
    id: randomUUID(),
    bakeryId: membership.bakeryId,
    ingredientId: ingredient.id,
    ingredientName: ingredient.name,
    kind,
    quantity: input.quantity,
    costCents: kind === 'purchase' ? (input.costCents ?? null) : null,
    occurredOn: input.occurredOn,
    note: input.note,
    createdAt: now,
  })
  return { ingredient: updated, event }
}

export async function recordIngredientPurchase(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: InventoryEventInput,
  bakeryId?: string
) {
  return recordInventoryEvent(store, actor, 'purchase', input, bakeryId)
}

export async function recordIngredientWaste(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: InventoryEventInput,
  bakeryId?: string
) {
  return recordInventoryEvent(store, actor, 'waste', input, bakeryId)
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
  }, nowIso())
}

export async function previewWebsiteImport(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: WebsiteImportInput,
  bakeryId?: string
): Promise<WebsiteImportPreview> {
  const user = requireActor(actor)
  const membership = await resolveMembership(store, user.userId, bakeryId)
  if (!membership) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(membership, membership.bakeryId, 'update-storefront')
  if (input.html.trim()) {
    return parseWebsiteHtml(input.html, input.url)
  }
  const fetched = await fetchPublicWebsiteHtml(input.url)
  return parseWebsiteHtml(fetched.html, fetched.sourceUrl)
}

export async function applyWebsiteImport(
  store: WorkspaceStore,
  actor: WorkspaceActor | null,
  input: WebsiteImportInput,
  bakeryId?: string
): Promise<{ bakeryName: string; createdItems: string[]; skippedItems: string[]; preview: WebsiteImportPreview }> {
  const preview = await previewWebsiteImport(store, actor, input, bakeryId)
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
    await store.createCatalogItem(bakery.id, {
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
    }, nowIso())
    existingNames.add(cue.name.toLowerCase())
    createdItems.push(cue.name)
  }
  return { bakeryName: bakery.name, createdItems, skippedItems, preview }
}

export { emptyUsage }
