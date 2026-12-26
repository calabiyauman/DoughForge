import { randomUUID } from 'crypto'
import type { WorkspaceStore } from '@/lib/workspace/store'
import { defaultStorefront, normalizeBakery, normalizeCatalogItem } from '@/lib/workspace/profile'
import type { Bakery, Campaign, CatalogItem, CatalogItemInput, CatalogPhoto, CatalogPhotoUpload, Ingredient, IngredientInput, InventoryEvent, Invoice, Location, Membership, OnboardingInput, Recipe, RequestStatus, SalesRow, ShopRequest, StorefrontSettings } from '@/lib/workspace/types'

export class MemoryWorkspaceStore implements WorkspaceStore {
  private bakeries = new Map<string, Bakery>()
  private memberships: Membership[] = []
  private locations: Location[] = []
  private campaigns = new Map<string, Campaign>()
  private catalog = new Map<string, CatalogItem>()
  private photos = new Map<string, { photo: CatalogPhoto; bytes: Uint8Array }>()
  private sales: SalesRow[] = []
  private requests: ShopRequest[] = []
  private invoices: Invoice[] = []
  private ingredients: Ingredient[] = []
  private recipes: Recipe[] = []
  private inventoryEvents: InventoryEvent[] = []

  async findMembershipsByUser(userId: string): Promise<Membership[]> {
    return this.memberships.filter((membership) => membership.userId === userId)
  }

  async findMembership(userId: string, bakeryId: string): Promise<Membership | null> {
    return this.memberships.find((membership) => membership.userId === userId && membership.bakeryId === bakeryId) ?? null
  }

  async getBakery(bakeryId: string): Promise<Bakery | null> {
    const bakery = this.bakeries.get(bakeryId)
    return bakery ? normalizeBakery(bakery) : null
  }

  async findBakeryBySlug(slug: string): Promise<Bakery | null> {
    const bakery = [...this.bakeries.values()].map(normalizeBakery).find((entry) => entry.storefront.slug === slug)
    return bakery ?? null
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
    const locations = input.locations.map((location) => ({
      id: randomUUID(),
      bakeryId: bakery.id,
      name: location.name,
      city: location.city,
      region: location.region,
      createdAt: now,
      updatedAt: now,
    }))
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
    this.locations = this.locations.filter((location) => location.bakeryId !== bakeryId)
    const locations = input.locations.map((location) => ({
      id: randomUUID(),
      bakeryId,
      name: location.name,
      city: location.city,
      region: location.region,
      createdAt: now,
      updatedAt: now,
    }))
    this.locations.push(...locations)
    return { bakery, locations }
  }

  async createCampaign(bakeryId: string, userId: string, title: string, detail: string, now: string) {
    const campaign: Campaign = {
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

  async updateCampaign(campaignId: string, title: string, detail: string, now: string) {
    const current = this.campaigns.get(campaignId)
    if (!current) {
      throw new Error('Campaign missing from memory store.')
    }
    const campaign = { ...current, title, detail, status: 'draft' as const, updatedAt: now }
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

  async updateCatalogItem(itemId: string, input: CatalogItemInput, now: string) {
    const current = this.catalog.get(itemId)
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

  async createPhoto(bakeryId: string, upload: CatalogPhotoUpload, now: string) {
    const photo: CatalogPhoto = {
      id: randomUUID(),
      bakeryId,
      contentType: upload.contentType,
      byteSize: upload.bytes.byteLength,
      createdAt: now,
    }
    this.photos.set(photo.id, { photo, bytes: upload.bytes })
    return photo
  }

  async listSales(bakeryId: string): Promise<SalesRow[]> {
    return this.sales
      .filter((row) => row.bakeryId === bakeryId)
      .sort((a, b) => b.soldOn.localeCompare(a.soldOn))
  }

  async importSales(bakeryId: string, rows: Array<Omit<SalesRow, 'id' | 'bakeryId' | 'importedAt'>>, now: string) {
    const imported = rows.map((row) => ({
      id: randomUUID(),
      bakeryId,
      ...row,
      importedAt: now,
    }))
    this.sales.push(...imported)
    return imported
  }

  async listRequests(bakeryId: string): Promise<ShopRequest[]> {
    return this.requests
      .filter((request) => request.bakeryId === bakeryId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  async getRequest(requestId: string): Promise<ShopRequest | null> {
    return this.requests.find((request) => request.id === requestId) ?? null
  }

  async createRequest(request: ShopRequest): Promise<ShopRequest> {
    this.requests.push(request)
    return request
  }

  async updateRequestStatus(requestId: string, status: RequestStatus, now: string) {
    const current = this.requests.find((request) => request.id === requestId)
    if (!current) {
      throw new Error('Request missing from memory store.')
    }
    const updated = { ...current, status, updatedAt: now }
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

  async updateIngredient(ingredient: Ingredient): Promise<Ingredient> {
    this.ingredients = this.ingredients.map((entry) => entry.id === ingredient.id ? ingredient : entry)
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

  async saveRecipe(recipe: Recipe): Promise<Recipe> {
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

  async createInventoryEvent(event: InventoryEvent): Promise<InventoryEvent> {
    this.inventoryEvents.push(event)
    return event
  }

  async ensureIndexes(): Promise<void> {
    return
  }

  seedMembership(membership: Membership) {
    this.memberships.push(membership)
  }
}
