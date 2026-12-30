import { randomUUID } from 'crypto'
import { isDeepStrictEqual } from 'node:util'
import { WorkspaceValidationError } from '@/lib/workspace/errors'
import { applyInventoryDelta, STOCK_CHANGED } from '@/lib/workspace/inventory'
import type { WorkspaceStore } from '@/lib/workspace/store'
import { analyticsEventIsRetained, analyticsRetentionCutoffIso } from '@/lib/workspace/analytics'
import { reconcileLocations } from '@/lib/workspace/locations'
import { canAutoConfirmFixed, capacityCheckedRequest, requestFitsCapacity, requestFitsDailyLimit } from '@/lib/workspace/capacity'
import { buildInvoiceFromRequest } from '@/lib/workspace/invoices'
import { DEFAULT_BAKERY_ADS, defaultStorefront, normalizeBakery, normalizeCatalogItem, normalizeShopRequest, PRODUCT_CHANGED } from '@/lib/workspace/profile'
import type { AdSpendRecord, AiContextImportRecord, AnalyticsEvent, Bakery, BakeryAdsSettings, BakeryPaymentHandles, BakeryTenantRestoreSnapshot, Campaign, CampaignPlan, CatalogItem, CatalogItemInput, CatalogPhoto, CatalogPhotoUpload, Idea, Ingredient, IngredientInput, InventoryEvent, Invoice, Location, Membership, OnboardingInput, Recipe, ReminderAnswer, RequestStatus, SalesRow, ShopRequest, StorefrontSettings } from '@/lib/workspace/types'

export class MemoryWorkspaceStore implements WorkspaceStore {
  // Records kept outside this store, such as assistant chats, that must go with the bakery.
  readonly onTenantPurge: Array<(bakeryId: string) => void> = []

  private bakeries = new Map<string, Bakery>()
  private memberships: Membership[] = []
  private locations: Location[] = []
  private campaigns = new Map<string, Campaign>()
  private ideas: Idea[] = []
  private reminderAnswers: ReminderAnswer[] = []
  private catalog = new Map<string, CatalogItem>()
  private photos = new Map<string, { photo: CatalogPhoto; bytes: Uint8Array }>()
  private sales: SalesRow[] = []
  private requests: ShopRequest[] = []
  private invoices: Invoice[] = []
  private ingredients: Ingredient[] = []
  private recipes: Recipe[] = []
  private inventoryEvents: InventoryEvent[] = []
  private analyticsEvents: AnalyticsEvent[] = []
  private adSpend: AdSpendRecord[] = []
  private aiContextImports: AiContextImportRecord[] = []

  async findMembershipsByUser(userId: string): Promise<Membership[]> {
    return this.memberships.filter((membership) => membership.userId === userId)
  }

  async findMembership(userId: string, bakeryId: string): Promise<Membership | null> {
    return this.memberships.find((membership) => membership.userId === userId && membership.bakeryId === bakeryId) ?? null
  }

  async listMembershipsByBakery(bakeryId: string): Promise<Membership[]> {
    return this.memberships
      .filter((membership) => membership.bakeryId === bakeryId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  }

  async getBakery(bakeryId: string): Promise<Bakery | null> {
    const bakery = this.bakeries.get(bakeryId)
    return bakery ? normalizeBakery(bakery) : null
  }

  async findBakeryBySlug(slug: string): Promise<Bakery | null> {
    const bakery = [...this.bakeries.values()].map(normalizeBakery).find((entry) => entry.storefront.slug === slug)
    return bakery ?? null
  }

  async findBakeryForExistingOrder(slug: string): Promise<Bakery | null> {
    return this.findBakeryBySlug(slug)
  }

  async updateStorefront(bakeryId: string, storefront: StorefrontSettings, now: string) {
    const current = await this.getBakery(bakeryId)
    if (!current) {
      throw new Error('Bakery missing from memory store.')
    }
    const bakery = { ...current, storefront, updatedAt: now }
    this.bakeries.set(bakeryId, bakery)
    return bakery
  }

  async setBakeryLogo(bakeryId: string, logoId: string, now: string) {
    const bakery = await this.getBakery(bakeryId)
    if (!bakery) throw new Error('Bakery missing from memory store.')
    this.bakeries.set(bakeryId, { ...bakery, logoId, updatedAt: now })
  }

  async setBakeryPayments(bakeryId: string, payments: BakeryPaymentHandles, now: string) {
    const bakery = await this.getBakery(bakeryId)
    if (!bakery) throw new Error('Bakery missing from memory store.')
    this.bakeries.set(bakeryId, { ...bakery, payments: { ...payments }, updatedAt: now })
  }

  async setBakeryChatButton(bakeryId: string, on: boolean, now: string) {
    const bakery = await this.getBakery(bakeryId)
    if (!bakery) throw new Error('Bakery missing from memory store.')
    this.bakeries.set(bakeryId, { ...bakery, chatButton: on, updatedAt: now })
  }

  async updateBakeryAds(bakeryId: string, ads: BakeryAdsSettings, now: string) {
    const current = await this.getBakery(bakeryId)
    if (!current) {
      throw new Error('Bakery missing from memory store.')
    }
    const bakery = { ...current, ads, updatedAt: now }
    this.bakeries.set(bakeryId, bakery)
    return bakery
  }

  async listAdSpend(bakeryId: string): Promise<AdSpendRecord[]> {
    return this.adSpend
      .filter((record) => record.bakeryId === bakeryId)
      .sort((a, b) => b.spentOn.localeCompare(a.spentOn) || b.createdAt.localeCompare(a.createdAt))
  }

  async createAdSpend(record: AdSpendRecord): Promise<AdSpendRecord> {
    this.adSpend.push(record)
    return record
  }

  async listAiContextImports(bakeryId: string): Promise<AiContextImportRecord[]> {
    return this.aiContextImports
      .filter((record) => record.bakeryId === bakeryId)
      .sort((a, b) => b.importedAt.localeCompare(a.importedAt))
  }

  async saveAiContextImport(record: AiContextImportRecord): Promise<AiContextImportRecord> {
    this.aiContextImports = this.aiContextImports.filter((entry) => !(entry.bakeryId === record.bakeryId && entry.provider === record.provider))
    this.aiContextImports.push(record)
    return record
  }

  async listLocations(bakeryId: string): Promise<Location[]> {
    return this.locations.filter((location) => location.bakeryId === bakeryId)
  }

  async listCampaigns(bakeryId: string): Promise<Campaign[]> {
    return [...this.campaigns.values()]
      .filter((campaign) => campaign.bakeryId === bakeryId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  async getCampaign(campaignId: string): Promise<Campaign | null> {
    return this.campaigns.get(campaignId) ?? null
  }

  async createBakeryWithOwner(userId: string, input: OnboardingInput, now: string) {
    const bakery: Bakery = {
      id: randomUUID(),
      name: input.name,
      timezone: input.timezone,
      tone: input.tone,
      branding: input.branding,
      hours: input.hours,
      goals: input.goals,
      voiceSample: input.voiceSample,
      defaultLeadTimeHours: input.defaultLeadTimeHours,
      storefront: defaultStorefront(input.name, ''),
      ads: { ...DEFAULT_BAKERY_ADS },
      onboardingComplete: true,
      createdAt: now,
      updatedAt: now,
    }
    bakery.storefront = defaultStorefront(input.name, bakery.id)
    const membership: Membership = {
      id: randomUUID(),
      bakeryId: bakery.id,
      userId,
      role: 'owner',
      createdAt: now,
    }
    const locations = reconcileLocations(bakery.id, input.locations, [], now)
    this.bakeries.set(bakery.id, bakery)
    this.memberships.push(membership)
    this.locations.push(...locations)
    return { bakery, membership, locations }
  }

  async updateBakery(bakeryId: string, input: OnboardingInput, now: string) {
    const current = this.bakeries.get(bakeryId)
    if (!current) {
      throw new Error('Bakery missing from memory store.')
    }
    const bakery: Bakery = {
      ...current,
      name: input.name,
      timezone: input.timezone,
      tone: input.tone,
      branding: input.branding,
      hours: input.hours,
      goals: input.goals,
      voiceSample: input.voiceSample,
      defaultLeadTimeHours: input.defaultLeadTimeHours,
      onboardingComplete: true,
      updatedAt: now,
    }
    this.bakeries.set(bakeryId, bakery)
    const existing = this.locations.filter((location) => location.bakeryId === bakeryId)
    const locations = reconcileLocations(bakeryId, input.locations, existing, now)
    this.locations = this.locations.filter((location) => location.bakeryId !== bakeryId)
    this.locations.push(...locations)
    return { bakery, locations }
  }

  async createCampaign(bakeryId: string, userId: string, title: string, detail: string, now: string, plan: Partial<CampaignPlan> = {}) {
    const campaign: Campaign = {
      ...plan,
      id: randomUUID(),
      bakeryId,
      title,
      detail,
      status: 'draft',
      createdBy: userId,
      createdAt: now,
      updatedAt: now,
    }
    this.campaigns.set(campaign.id, campaign)
    return campaign
  }

  async updateCampaign(campaignId: string, title: string, detail: string, now: string, plan: Partial<CampaignPlan> = {}) {
    const current = this.campaigns.get(campaignId)
    if (!current) {
      throw new Error('Campaign missing from memory store.')
    }
    const campaign = { ...current, ...plan, title, detail, status: 'draft' as const, updatedAt: now }
    this.campaigns.set(campaignId, campaign)
    return campaign
  }

  async updateCampaignStatus(campaignId: string, status: Campaign['status'], now: string) {
    const current = this.campaigns.get(campaignId)
    if (!current) {
      throw new Error('Campaign missing from memory store.')
    }
    const campaign = { ...current, status, updatedAt: now }
    this.campaigns.set(campaignId, campaign)
    return campaign
  }

  async deleteCampaign(bakeryId: string, campaignId: string): Promise<void> {
    if (this.campaigns.get(campaignId)?.bakeryId === bakeryId) this.campaigns.delete(campaignId)
  }

  async listIdeas(bakeryId: string): Promise<Idea[]> {
    return this.ideas.filter((idea) => idea.bakeryId === bakeryId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  async getIdea(ideaId: string): Promise<Idea | null> {
    return this.ideas.find((idea) => idea.id === ideaId) ?? null
  }

  async saveIdea(idea: Idea): Promise<Idea> {
    this.ideas = [...this.ideas.filter((entry) => entry.id !== idea.id), idea]
    return idea
  }

  async deleteIdea(bakeryId: string, ideaId: string): Promise<void> {
    this.ideas = this.ideas.filter((idea) => idea.id !== ideaId || idea.bakeryId !== bakeryId)
  }

  async listReminderAnswers(bakeryId: string): Promise<ReminderAnswer[]> {
    return this.reminderAnswers.filter((answer) => answer.bakeryId === bakeryId)
  }

  async saveReminderAnswer(answer: ReminderAnswer): Promise<ReminderAnswer> {
    this.reminderAnswers = [...this.reminderAnswers.filter((entry) => entry.bakeryId !== answer.bakeryId || entry.key !== answer.key), answer]
    return answer
  }

  async deleteReminderAnswers(bakeryId: string, keys: string[]): Promise<void> {
    this.reminderAnswers = this.reminderAnswers.filter((answer) => answer.bakeryId !== bakeryId || !keys.includes(answer.key))
  }

  async listCatalog(bakeryId: string): Promise<CatalogItem[]> {
    return [...this.catalog.values()]
      .filter((item) => item.bakeryId === bakeryId)
      .map(normalizeCatalogItem)
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  async getCatalogItem(itemId: string): Promise<CatalogItem | null> {
    const item = this.catalog.get(itemId)
    return item ? normalizeCatalogItem(item) : null
  }

  async createCatalogItem(bakeryId: string, input: CatalogItemInput, now: string) {
    const item = normalizeCatalogItem({
      id: randomUUID(),
      bakeryId,
      ...input,
      createdAt: now,
      updatedAt: now,
    } as CatalogItem)
    this.catalog.set(item.id, item)
    return item
  }

  async updateCatalogItem(itemId: string, input: CatalogItemInput, now: string, expected?: CatalogItem) {
    const current = this.catalog.get(itemId)
    if (expected && !isDeepStrictEqual(current, expected)) throw new WorkspaceValidationError([PRODUCT_CHANGED])
    if (!current) {
      throw new Error('Catalog item missing from memory store.')
    }
    const item = normalizeCatalogItem({ ...current, ...input, updatedAt: now })
    this.catalog.set(itemId, item)
    return item
  }

  async listPhotos(bakeryId: string): Promise<CatalogPhoto[]> {
    return [...this.photos.values()]
      .map((entry) => entry.photo)
      .filter((photo) => photo.bakeryId === bakeryId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  async getPhoto(photoId: string): Promise<CatalogPhoto | null> {
    return this.photos.get(photoId)?.photo ?? null
  }

  async getPhotoBytes(photoId: string): Promise<{ photo: CatalogPhoto; bytes: Uint8Array } | null> {
    return this.photos.get(photoId) ?? null
  }

  async createPhoto(bakeryId: string, upload: CatalogPhotoUpload, now: string, addedBy?: string) {
    const photo: CatalogPhoto = {
      id: randomUUID(),
      bakeryId,
      contentType: upload.contentType,
      byteSize: upload.bytes.byteLength,
      ...(upload.caption && { caption: upload.caption }),
      ...(addedBy && { addedBy }),
      createdAt: now,
    }
    this.photos.set(photo.id, { photo, bytes: upload.bytes })
    return photo
  }

  async updatePhotoCaption(photoId: string, caption: string): Promise<CatalogPhoto> {
    const entry = this.photos.get(photoId)
    if (!entry) throw new Error('Photo missing from memory store.')
    const photo = { ...entry.photo, caption }
    this.photos.set(photoId, { ...entry, photo })
    return photo
  }

  async deletePhoto(bakeryId: string, photoId: string): Promise<void> {
    if (this.photos.get(photoId)?.photo.bakeryId === bakeryId) this.photos.delete(photoId)
  }

  async listSales(bakeryId: string): Promise<SalesRow[]> {
    return this.sales
      .filter((row) => row.bakeryId === bakeryId)
      .sort((a, b) => b.soldOn.localeCompare(a.soldOn))
  }

  async importSales(bakeryId: string, rows: Array<Omit<SalesRow, 'id' | 'bakeryId' | 'importedAt'> & { id?: string }>, now: string) {
    const taken = new Set(this.sales.map((row) => row.id))
    const imported: SalesRow[] = []
    for (const row of rows) {
      const id = row.id ?? randomUUID()
      if (taken.has(id)) continue
      taken.add(id)
      imported.push({ ...row, id, bakeryId, importedAt: now })
    }
    this.sales = this.sales.concat(imported)
    return imported
  }

  async setSalesLocation(bakeryId: string, importedAt: string, locationId: string): Promise<void> {
    this.sales = this.sales.map((row) => row.bakeryId === bakeryId && row.importedAt === importedAt ? { ...row, locationId } : row)
  }

  async listRequests(bakeryId: string): Promise<ShopRequest[]> {
    return this.requests
      .filter((request) => request.bakeryId === bakeryId)
      .map(normalizeShopRequest)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  async listRequestsForDate(bakeryId: string, date: string): Promise<ShopRequest[]> {
    return this.requests.filter(request => request.bakeryId === bakeryId && request.preferredDate === date).map(normalizeShopRequest)
  }

  async getRequest(requestId: string): Promise<ShopRequest | null> {
    const request = this.requests.find((entry) => entry.id === requestId)
    return request ? normalizeShopRequest(request) : null
  }

  async createRequest(request: ShopRequest): Promise<ShopRequest> {
    const stored = normalizeShopRequest(request)
    this.requests.push(stored)
    return stored
  }

  async createCapacityManagedRequest(request: ShopRequest, expectedCatalog: CatalogItem[], allowWaitlist: boolean, displayedPricesMatch: boolean, expectedBakery: Bakery): Promise<ShopRequest> {
    // No await between the check and write: one in-memory operation.
    const catalog = [...this.catalog.values()].filter(item => item.bakeryId === request.bakeryId).map(normalizeCatalogItem)
    const existing = this.requests.filter(item => item.bakeryId === request.bakeryId).map(normalizeShopRequest)
    const bakery = this.bakeries.get(request.bakeryId)
    if (!bakery) throw new WorkspaceValidationError(['This bakery is no longer available.'])
    if (!isDeepStrictEqual(normalizeBakery(bakery).storefront, expectedBakery.storefront) || bakery.timezone !== expectedBakery.timezone || bakery.onboardingComplete !== expectedBakery.onboardingComplete) {
      throw new WorkspaceValidationError(['Shop settings changed. Reload the shop and review your request.'])
    }
    const dailyLimit = bakery.storefront.dailyItemLimits?.[request.locationId] ?? 0
    const autoConfirm = displayedPricesMatch && canAutoConfirmFixed(request, catalog, bakery.storefront.autoConfirmFixed === true)
    const stored = normalizeShopRequest(capacityCheckedRequest(request, catalog, expectedCatalog, existing, allowWaitlist, dailyLimit, autoConfirm))
    this.requests.push(stored)
    if (stored.status === 'confirmed') this.invoices.push(buildInvoiceFromRequest(bakery, stored, request.createdAt, randomUUID()))
    return stored
  }

  async promoteCapacityManagedRequest(request: ShopRequest, now: string): Promise<ShopRequest> {
    const current = this.requests.find(row => row.id === request.id)
    if (!current || !isDeepStrictEqual(normalizeShopRequest(current), normalizeShopRequest(request)) || current.status !== 'waitlisted') {
      throw new WorkspaceValidationError(['This order changed. Check its current status.'])
    }
    const catalog = [...this.catalog.values()].filter(item => item.bakeryId === request.bakeryId).map(normalizeCatalogItem)
    const existing = this.requests.filter(row => row.bakeryId === request.bakeryId)
    const dailyLimit = this.bakeries.get(request.bakeryId)?.storefront.dailyItemLimits?.[request.locationId] ?? 0
    if (!requestFitsCapacity(catalog, existing, current) || !requestFitsDailyLimit(current, existing, dailyLimit)) {
      throw new WorkspaceValidationError(['That waitlisted request still does not fit remaining capacity.'])
    }
    const updated = normalizeShopRequest({ ...current, status: 'requested', updatedAt: now })
    this.requests = this.requests.map(row => row.id === request.id ? updated : row)
    return updated
  }

  async updateRequestPickupWindow(request: ShopRequest, window: string, now: string): Promise<ShopRequest> {
    const current = this.requests.find(row => row.id === request.id)
    if (!current || !isDeepStrictEqual(normalizeShopRequest(current), normalizeShopRequest(request))) throw new WorkspaceValidationError(['This order changed. Refresh and try again.'])
    const updated = normalizeShopRequest({ ...current, pickupWindow: window, updatedAt: now })
    this.requests = this.requests.map(row => row.id === request.id ? updated : row)
    return updated
  }

  async updateRequestStatus(requestId: string, status: RequestStatus, now: string, expected?: ShopRequest) {
    const current = this.requests.find((request) => request.id === requestId)
    if (expected && !isDeepStrictEqual(current, expected)) {
      throw new WorkspaceValidationError(['This order changed. Check its current status.'])
    }
    if (!current) {
      throw new Error('Request missing from memory store.')
    }
    const updated = normalizeShopRequest({ ...current, status, updatedAt: now })
    this.requests = this.requests.map((request) => request.id === requestId ? updated : request)
    return updated
  }

  async listInvoices(bakeryId: string): Promise<Invoice[]> {
    return this.invoices
      .filter((invoice) => invoice.bakeryId === bakeryId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  async getInvoice(invoiceId: string): Promise<Invoice | null> {
    return this.invoices.find((invoice) => invoice.id === invoiceId) ?? null
  }

  async getInvoiceByRequest(requestId: string): Promise<Invoice | null> {
    return this.invoices.find((invoice) => invoice.requestId === requestId) ?? null
  }

  async createInvoice(invoice: Invoice): Promise<Invoice> {
    this.invoices.push(invoice)
    return invoice
  }

  async updateInvoice(invoice: Invoice): Promise<Invoice> {
    this.invoices = this.invoices.map((entry) => entry.id === invoice.id ? invoice : entry)
    return invoice
  }

  async listIngredients(bakeryId: string): Promise<Ingredient[]> {
    return this.ingredients
      .filter((ingredient) => ingredient.bakeryId === bakeryId)
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  async getIngredient(ingredientId: string): Promise<Ingredient | null> {
    return this.ingredients.find((ingredient) => ingredient.id === ingredientId) ?? null
  }

  async createIngredient(bakeryId: string, input: IngredientInput, now: string): Promise<Ingredient> {
    const ingredient: Ingredient = {
      id: randomUUID(),
      bakeryId,
      name: input.name,
      unit: input.unit,
      onHandQuantity: input.onHandQuantity,
      costPerUnitCents: input.costPerUnitCents ?? null,
      createdAt: now,
      updatedAt: now,
    }
    this.ingredients.push(ingredient)
    return ingredient
  }

  async updateIngredient(ingredient: Ingredient, expected?: Ingredient, event?: InventoryEvent): Promise<Ingredient> {
    if (expected && !isDeepStrictEqual(this.ingredients.find(entry => entry.id === ingredient.id), expected)) {
      throw new WorkspaceValidationError(['This ingredient changed. Check its current stock.'])
    }
    this.ingredients = this.ingredients.map((entry) => entry.id === ingredient.id ? ingredient : entry)
    if (event) this.inventoryEvents.push(event)
    return ingredient
  }

  async listRecipes(bakeryId: string): Promise<Recipe[]> {
    return this.recipes
      .filter((recipe) => recipe.bakeryId === bakeryId)
      .sort((a, b) => a.catalogItemName.localeCompare(b.catalogItemName))
  }

  async getRecipe(recipeId: string): Promise<Recipe | null> {
    return this.recipes.find((recipe) => recipe.id === recipeId) ?? null
  }

  async getRecipeByCatalogItem(bakeryId: string, catalogItemId: string): Promise<Recipe | null> {
    return this.recipes.find((recipe) => recipe.bakeryId === bakeryId && recipe.catalogItemId === catalogItemId) ?? null
  }

  async saveRecipe(recipe: Recipe, { createOnly, expected }: { createOnly?: boolean; expected?: Recipe } = {}): Promise<Recipe> {
    if (expected && !isDeepStrictEqual(this.recipes.find((entry) => entry.id === recipe.id), expected)) {
      throw new WorkspaceValidationError(['This recipe changed. Check its current ingredients.'])
    }
    if (createOnly && this.recipes.some(row => row.bakeryId === recipe.bakeryId && row.catalogItemId === recipe.catalogItemId)) {
      throw new WorkspaceValidationError(['This product already has a recipe.'])
    }
    const existing = this.recipes.find((entry) => entry.id === recipe.id)
    this.recipes = existing
      ? this.recipes.map((entry) => entry.id === recipe.id ? recipe : entry)
      : [...this.recipes, recipe]
    return recipe
  }

  async listInventoryEvents(bakeryId: string): Promise<InventoryEvent[]> {
    return this.inventoryEvents
      .filter((event) => event.bakeryId === bakeryId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  async recordInventoryEvent(event: InventoryEvent, expected?: Ingredient): Promise<Ingredient> {
    const current = this.ingredients.find((entry) => entry.id === event.ingredientId && entry.bakeryId === event.bakeryId)
    const onHandQuantity = applyInventoryDelta(current?.onHandQuantity ?? 0, event.kind, event.quantity)
    if (!current || onHandQuantity < 0 || (expected && !isDeepStrictEqual(current, expected))) {
      throw new WorkspaceValidationError([STOCK_CHANGED])
    }
    const updated = { ...current, onHandQuantity, updatedAt: event.createdAt }
    this.ingredients = this.ingredients.map((entry) => entry.id === updated.id ? updated : entry)
    this.inventoryEvents.push(event)
    return updated
  }

  async createAnalyticsEvent(event: AnalyticsEvent): Promise<AnalyticsEvent> {
    await this.pruneExpiredAnalyticsEvents(analyticsRetentionCutoffIso())
    if (analyticsEventIsRetained(event.createdAt, analyticsRetentionCutoffIso())) {
      this.analyticsEvents.push(event)
    }
    return event
  }

  async listBakeryAnalyticsEvents(bakeryId: string): Promise<AnalyticsEvent[]> {
    await this.pruneExpiredAnalyticsEvents(analyticsRetentionCutoffIso())
    return this.analyticsEvents
      .filter((event) => event.bakeryId === bakeryId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  async listPlatformAnalyticsEvents(): Promise<AnalyticsEvent[]> {
    await this.pruneExpiredAnalyticsEvents(analyticsRetentionCutoffIso())
    return this.analyticsEvents
      .filter((event) => event.bakeryId == null)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  async pruneExpiredAnalyticsEvents(cutoffIso: string): Promise<void> {
    this.analyticsEvents = this.analyticsEvents.filter((event) => analyticsEventIsRetained(event.createdAt, cutoffIso))
  }

  async deleteBakeryTenant(bakeryId: string): Promise<{ removedMemberships: number }> {
    if (!this.bakeries.has(bakeryId)) {
      throw new Error('Bakery missing from memory store.')
    }
    const removedMemberships = this.memberships.filter((membership) => membership.bakeryId === bakeryId).length
    this.bakeries.delete(bakeryId)
    this.memberships = this.memberships.filter((membership) => membership.bakeryId !== bakeryId)
    this.locations = this.locations.filter((location) => location.bakeryId !== bakeryId)
    this.campaigns = new Map([...this.campaigns.entries()].filter(([, campaign]) => campaign.bakeryId !== bakeryId))
    this.ideas = this.ideas.filter((idea) => idea.bakeryId !== bakeryId)
    this.reminderAnswers = this.reminderAnswers.filter((answer) => answer.bakeryId !== bakeryId)
    this.catalog = new Map([...this.catalog.entries()].filter(([, item]) => item.bakeryId !== bakeryId))
    this.photos = new Map([...this.photos.entries()].filter(([, entry]) => entry.photo.bakeryId !== bakeryId))
    this.sales = this.sales.filter((row) => row.bakeryId !== bakeryId)
    this.requests = this.requests.filter((request) => request.bakeryId !== bakeryId)
    this.invoices = this.invoices.filter((invoice) => invoice.bakeryId !== bakeryId)
    this.ingredients = this.ingredients.filter((ingredient) => ingredient.bakeryId !== bakeryId)
    this.recipes = this.recipes.filter((recipe) => recipe.bakeryId !== bakeryId)
    this.inventoryEvents = this.inventoryEvents.filter((event) => event.bakeryId !== bakeryId)
    this.analyticsEvents = this.analyticsEvents.filter((event) => event.bakeryId !== bakeryId)
    this.adSpend = this.adSpend.filter((record) => record.bakeryId !== bakeryId)
    this.aiContextImports = this.aiContextImports.filter((record) => record.bakeryId !== bakeryId)
    for (const purge of this.onTenantPurge) purge(bakeryId)
    return { removedMemberships }
  }

  async replaceBakeryTenant(bakeryId: string, snapshot: BakeryTenantRestoreSnapshot): Promise<void> {
    if (!this.bakeries.has(bakeryId) || snapshot.bakery.id !== bakeryId) {
      throw new Error('Bakery missing from memory store.')
    }
    const keptPhotos = new Map<string, { photo: CatalogPhoto; bytes: Uint8Array }>()
    for (const photo of snapshot.photos) {
      const existing = this.photos.get(photo.id)
      if (existing && existing.photo.bakeryId === bakeryId) {
        keptPhotos.set(photo.id, { photo: { ...photo, bakeryId }, bytes: existing.bytes })
      }
    }
    this.memberships = this.memberships.filter((membership) => membership.bakeryId !== bakeryId)
    this.locations = this.locations.filter((location) => location.bakeryId !== bakeryId)
    this.campaigns = new Map([...this.campaigns.entries()].filter(([, campaign]) => campaign.bakeryId !== bakeryId))
    this.ideas = this.ideas.filter((idea) => idea.bakeryId !== bakeryId)
    this.reminderAnswers = this.reminderAnswers.filter((answer) => answer.bakeryId !== bakeryId)
    this.catalog = new Map([...this.catalog.entries()].filter(([, item]) => item.bakeryId !== bakeryId))
    this.photos = new Map([...this.photos.entries()].filter(([, entry]) => entry.photo.bakeryId !== bakeryId))
    this.sales = this.sales.filter((row) => row.bakeryId !== bakeryId)
    this.requests = this.requests.filter((request) => request.bakeryId !== bakeryId)
    this.invoices = this.invoices.filter((invoice) => invoice.bakeryId !== bakeryId)
    this.ingredients = this.ingredients.filter((ingredient) => ingredient.bakeryId !== bakeryId)
    this.recipes = this.recipes.filter((recipe) => recipe.bakeryId !== bakeryId)
    this.inventoryEvents = this.inventoryEvents.filter((event) => event.bakeryId !== bakeryId)
    this.analyticsEvents = this.analyticsEvents.filter((event) => event.bakeryId !== bakeryId)
    this.adSpend = this.adSpend.filter((record) => record.bakeryId !== bakeryId)
    this.aiContextImports = this.aiContextImports.filter((record) => record.bakeryId !== bakeryId)
    for (const purge of this.onTenantPurge) purge(bakeryId)

    this.bakeries.set(bakeryId, normalizeBakery({ ...snapshot.bakery, id: bakeryId }))
    this.memberships.push(...snapshot.memberships.map((membership) => ({ ...membership, bakeryId })))
    this.locations.push(...snapshot.locations.map((location) => ({ ...location, bakeryId })))
    for (const campaign of snapshot.campaigns) this.campaigns.set(campaign.id, { ...campaign, bakeryId })
    this.ideas.push(...snapshot.ideas.map((idea) => ({ ...idea, bakeryId })))
    this.reminderAnswers.push(...snapshot.reminderAnswers.map((answer) => ({ ...answer, bakeryId })))
    for (const item of snapshot.catalog) this.catalog.set(item.id, normalizeCatalogItem({ ...item, bakeryId }))
    for (const [photoId, entry] of keptPhotos) this.photos.set(photoId, entry)
    this.sales.push(...snapshot.sales.map((row) => ({ ...row, bakeryId })))
    this.requests.push(...snapshot.requests.map((request) => normalizeShopRequest({ ...request, bakeryId })))
    this.invoices.push(...snapshot.invoices.map((invoice) => ({ ...invoice, bakeryId })))
    this.ingredients.push(...snapshot.ingredients.map((ingredient) => ({ ...ingredient, bakeryId })))
    this.recipes.push(...snapshot.recipes.map((recipe) => ({ ...recipe, bakeryId })))
    this.inventoryEvents.push(...snapshot.inventoryEvents.map((event) => ({ ...event, bakeryId })))
    this.analyticsEvents.push(...snapshot.analyticsEvents.map((event) => ({ ...event, bakeryId })))
    this.adSpend.push(...(snapshot.adSpend ?? []).map((record) => ({ ...record, bakeryId })))
    this.aiContextImports.push(...(snapshot.aiContextImports ?? []).map((record) => ({ ...record, bakeryId })))
  }

  async ensureIndexes(): Promise<void> {
    return
  }

  seedMembership(membership: Membership) {
    this.memberships.push(membership)
  }
}
