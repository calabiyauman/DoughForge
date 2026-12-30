import type {
  Bakery,
  BakeryPaymentHandles,
  BakeryTenantRestoreSnapshot,
  Campaign,
  CampaignPlan,
  Idea,
  ReminderAnswer,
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
  // Existing customer order links survive an owner closing the shop, but not a suspension.
  findBakeryForExistingOrder(slug: string): Promise<Bakery | null>
  updateStorefront(bakeryId: string, storefront: StorefrontSettings, now: string): Promise<Bakery>
  updateBakeryAds(bakeryId: string, ads: BakeryAdsSettings, now: string): Promise<Bakery>
  // An empty ID clears it.
  setBakeryLogo(bakeryId: string, logoId: string, now: string): Promise<void>
  setBakeryPayments(bakeryId: string, payments: BakeryPaymentHandles, now: string): Promise<void>
  setBakeryChatButton(bakeryId: string, on: boolean, now: string): Promise<void>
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
  createCampaign(bakeryId: string, userId: string, title: string, detail: string, now: string, plan?: Partial<CampaignPlan>): Promise<Campaign>
  updateCampaign(campaignId: string, title: string, detail: string, now: string, plan?: Partial<CampaignPlan>): Promise<Campaign>
  updateCampaignStatus(campaignId: string, status: CampaignStatus, now: string): Promise<Campaign>
  deleteCampaign(bakeryId: string, campaignId: string): Promise<void>
  listIdeas(bakeryId: string): Promise<Idea[]>
  getIdea(ideaId: string): Promise<Idea | null>
  saveIdea(idea: Idea): Promise<Idea>
  deleteIdea(bakeryId: string, ideaId: string): Promise<void>
  listReminderAnswers(bakeryId: string): Promise<ReminderAnswer[]>
  // Replaces the last answer to the same reminder.
  saveReminderAnswer(answer: ReminderAnswer): Promise<ReminderAnswer>
  deleteReminderAnswers(bakeryId: string, keys: string[]): Promise<void>
  listCatalog(bakeryId: string): Promise<CatalogItem[]>
  getCatalogItem(itemId: string): Promise<CatalogItem | null>
  createCatalogItem(bakeryId: string, input: CatalogItemInput, now: string): Promise<CatalogItem>
  updateCatalogItem(itemId: string, input: CatalogItemInput, now: string, expected?: CatalogItem): Promise<CatalogItem>
  listPhotos(bakeryId: string): Promise<CatalogPhoto[]>
  getPhoto(photoId: string): Promise<CatalogPhoto | null>
  getPhotoBytes(photoId: string): Promise<{ photo: CatalogPhoto; bytes: Uint8Array } | null>
  createPhoto(bakeryId: string, upload: CatalogPhotoUpload, now: string, addedBy?: string): Promise<CatalogPhoto>
  updatePhotoCaption(photoId: string, caption: string): Promise<CatalogPhoto>
  deletePhoto(bakeryId: string, photoId: string): Promise<void>
  listSales(bakeryId: string): Promise<SalesRow[]>
  // An ID that already exists is skipped, even when two imports race. Returns only the rows this call saved.
  importSales(bakeryId: string, rows: Array<Omit<SalesRow, 'id' | 'bakeryId' | 'importedAt'> & { id?: string }>, now: string): Promise<SalesRow[]>
  // For every row of one import. They were all saved with the same time.
  setSalesLocation(bakeryId: string, importedAt: string, locationId: string): Promise<void>
  listRequests(bakeryId: string): Promise<ShopRequest[]>
  listRequestsForDate(bakeryId: string, date: string): Promise<ShopRequest[]>
  getRequest(requestId: string): Promise<ShopRequest | null>
  createRequest(request: ShopRequest): Promise<ShopRequest>
  // Serializes the capacity check with the insert; waitlisted requests do not reserve capacity.
  createCapacityManagedRequest(request: ShopRequest, expectedCatalog: CatalogItem[], allowWaitlist: boolean, displayedPricesMatch: boolean, expectedBakery: Bakery): Promise<ShopRequest>
  promoteCapacityManagedRequest(request: ShopRequest, now: string): Promise<ShopRequest>
  updateRequestPickupWindow(request: ShopRequest, window: string, now: string): Promise<ShopRequest>
  updateRequestStatus(requestId: string, status: RequestStatus, now: string, expected?: ShopRequest): Promise<ShopRequest>
  listInvoices(bakeryId: string): Promise<Invoice[]>
  getInvoice(invoiceId: string): Promise<Invoice | null>
  getInvoiceByRequest(requestId: string): Promise<Invoice | null>
  createInvoice(invoice: Invoice): Promise<Invoice>
  updateInvoice(invoice: Invoice): Promise<Invoice>
  listIngredients(bakeryId: string): Promise<Ingredient[]>
  getIngredient(ingredientId: string): Promise<Ingredient | null>
  createIngredient(bakeryId: string, input: IngredientInput, now: string): Promise<Ingredient>
  // A changed amount needs its count event, saved with it or not at all.
  updateIngredient(ingredient: Ingredient, expected?: Ingredient, event?: InventoryEvent): Promise<Ingredient>
  listRecipes(bakeryId: string): Promise<Recipe[]>
  getRecipe(recipeId: string): Promise<Recipe | null>
  getRecipeByCatalogItem(bakeryId: string, catalogItemId: string): Promise<Recipe | null>
  // createOnly refuses to replace a recipe; expected refuses unless the saved one is unchanged.
  saveRecipe(recipe: Recipe, guard?: { createOnly?: boolean; expected?: Recipe }): Promise<Recipe>
  listInventoryEvents(bakeryId: string): Promise<InventoryEvent[]>
  // The only way to change stock by an amount: saves the event and moves stock together.
  // Refuses, saving neither, when waste exceeds stock or the ingredient differs from expected.
  recordInventoryEvent(event: InventoryEvent, expected?: Ingredient): Promise<Ingredient>
  createAnalyticsEvent(event: AnalyticsEvent): Promise<AnalyticsEvent>
  listBakeryAnalyticsEvents(bakeryId: string): Promise<AnalyticsEvent[]>
  listPlatformAnalyticsEvents(): Promise<AnalyticsEvent[]>
  pruneExpiredAnalyticsEvents(cutoffIso: string): Promise<void>
  deleteBakeryTenant(bakeryId: string): Promise<{ removedMemberships: number }>
  replaceBakeryTenant(bakeryId: string, snapshot: BakeryTenantRestoreSnapshot): Promise<void>
  ensureIndexes(): Promise<void>
}
