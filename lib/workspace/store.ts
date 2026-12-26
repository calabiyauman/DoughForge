import type {
  Bakery,
  BakeryTenantRestoreSnapshot,
  Campaign,
  CatalogItem,
  CatalogItemInput,
  CatalogPhoto,
  CatalogPhotoUpload,
  Location,
  Membership,
  OnboardingInput,
  CampaignStatus,
  AnalyticsEvent,
  Ingredient,
  IngredientInput,
  InventoryEvent,
  Invoice,
  Recipe,
  RecipeInput,
  RequestStatus,
  SalesRow,
  ShopRequest,
  StorefrontSettings,
  AdSpendRecord,
  BakeryAdsSettings,
  AiContextImportRecord,
} from '@/lib/workspace/types'

export interface WorkspaceStore {
  findMembershipsByUser(userId: string): Promise<Membership[]>
  findMembership(userId: string, bakeryId: string): Promise<Membership | null>
  listMembershipsByBakery(bakeryId: string): Promise<Membership[]>
  getBakery(bakeryId: string): Promise<Bakery | null>
  findBakeryBySlug(slug: string): Promise<Bakery | null>
  updateStorefront(bakeryId: string, storefront: StorefrontSettings, now: string): Promise<Bakery>
  updateBakeryAds(bakeryId: string, ads: BakeryAdsSettings, now: string): Promise<Bakery>
  listAdSpend(bakeryId: string): Promise<AdSpendRecord[]>
  createAdSpend(record: AdSpendRecord): Promise<AdSpendRecord>
  listAiContextImports(bakeryId: string): Promise<AiContextImportRecord[]>
  saveAiContextImport(record: AiContextImportRecord): Promise<AiContextImportRecord>
  listLocations(bakeryId: string): Promise<Location[]>
  listCampaigns(bakeryId: string): Promise<Campaign[]>
  getCampaign(campaignId: string): Promise<Campaign | null>
  createBakeryWithOwner(userId: string, input: OnboardingInput, now: string): Promise<{
    bakery: Bakery
    membership: Membership
    locations: Location[]
  }>
  updateBakery(bakeryId: string, input: OnboardingInput, now: string): Promise<{
    bakery: Bakery
    locations: Location[]
  }>
  createCampaign(bakeryId: string, userId: string, title: string, detail: string, now: string): Promise<Campaign>
  updateCampaign(campaignId: string, title: string, detail: string, now: string): Promise<Campaign>
  updateCampaignStatus(campaignId: string, status: CampaignStatus, now: string): Promise<Campaign>
  listCatalog(bakeryId: string): Promise<CatalogItem[]>
  getCatalogItem(itemId: string): Promise<CatalogItem | null>
  createCatalogItem(bakeryId: string, input: CatalogItemInput, now: string): Promise<CatalogItem>
  updateCatalogItem(itemId: string, input: CatalogItemInput, now: string): Promise<CatalogItem>
  listPhotos(bakeryId: string): Promise<CatalogPhoto[]>
  getPhoto(photoId: string): Promise<CatalogPhoto | null>
  getPhotoBytes(photoId: string): Promise<{ photo: CatalogPhoto; bytes: Uint8Array } | null>
  createPhoto(bakeryId: string, upload: CatalogPhotoUpload, now: string): Promise<CatalogPhoto>
  listSales(bakeryId: string): Promise<SalesRow[]>
  importSales(bakeryId: string, rows: Array<Omit<SalesRow, 'id' | 'bakeryId' | 'importedAt'>>, now: string): Promise<SalesRow[]>
  listRequests(bakeryId: string): Promise<ShopRequest[]>
  getRequest(requestId: string): Promise<ShopRequest | null>
  createRequest(request: ShopRequest): Promise<ShopRequest>
  updateRequestStatus(requestId: string, status: RequestStatus, now: string): Promise<ShopRequest>
  listInvoices(bakeryId: string): Promise<Invoice[]>
  getInvoice(invoiceId: string): Promise<Invoice | null>
  getInvoiceByRequest(requestId: string): Promise<Invoice | null>
  createInvoice(invoice: Invoice): Promise<Invoice>
  updateInvoice(invoice: Invoice): Promise<Invoice>
  listIngredients(bakeryId: string): Promise<Ingredient[]>
  getIngredient(ingredientId: string): Promise<Ingredient | null>
  createIngredient(bakeryId: string, input: IngredientInput, now: string): Promise<Ingredient>
  updateIngredient(ingredient: Ingredient): Promise<Ingredient>
  listRecipes(bakeryId: string): Promise<Recipe[]>
  getRecipe(recipeId: string): Promise<Recipe | null>
  getRecipeByCatalogItem(bakeryId: string, catalogItemId: string): Promise<Recipe | null>
  saveRecipe(recipe: Recipe): Promise<Recipe>
  listInventoryEvents(bakeryId: string): Promise<InventoryEvent[]>
  createInventoryEvent(event: InventoryEvent): Promise<InventoryEvent>
  createAnalyticsEvent(event: AnalyticsEvent): Promise<AnalyticsEvent>
  listBakeryAnalyticsEvents(bakeryId: string): Promise<AnalyticsEvent[]>
  listPlatformAnalyticsEvents(): Promise<AnalyticsEvent[]>
  pruneExpiredAnalyticsEvents(cutoffIso: string): Promise<void>
  deleteBakeryTenant(bakeryId: string): Promise<{ removedMemberships: number }>
  replaceBakeryTenant(bakeryId: string, snapshot: BakeryTenantRestoreSnapshot): Promise<void>
  ensureIndexes(): Promise<void>
}
