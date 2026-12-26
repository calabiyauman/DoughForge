import { randomUUID } from 'crypto'
import { Binary, type Db, type Document } from 'mongodb'
import { getMongoDb } from '@/lib/workspace/mongo'
import type { WorkspaceStore } from '@/lib/workspace/store'
import { defaultStorefront, normalizeBakery, normalizeCatalogItem } from '@/lib/workspace/profile'
import type { Bakery, Campaign, CatalogItem, CatalogItemInput, CatalogPhoto, CatalogPhotoUpload, Ingredient, IngredientInput, InventoryEvent, Invoice, Location, Membership, OnboardingInput, Recipe, RequestStatus, SalesRow, ShopRequest, StorefrontSettings } from '@/lib/workspace/types'

type BakeryDoc = Bakery & { _id: string }
type MembershipDoc = Membership & { _id: string }
type LocationDoc = Location & { _id: string }
type CampaignDoc = Campaign & { _id: string }
type CatalogDoc = CatalogItem & { _id: string }
type PhotoDoc = CatalogPhoto & { _id: string; bytes: Binary }
type SalesDoc = SalesRow & { _id: string }
type RequestDoc = ShopRequest & { _id: string }
type InvoiceDoc = Invoice & { _id: string }
type IngredientDoc = Ingredient & { _id: string }
type RecipeDoc = Recipe & { _id: string }
type InventoryEventDoc = InventoryEvent & { _id: string }

function fromBakery(doc: BakeryDoc): Bakery {
  const { _id, ...bakery } = doc
  return { ...bakery, id: bakery.id || _id }
}

function fromMembership(doc: MembershipDoc): Membership {
  const { _id, ...membership } = doc
  return { ...membership, id: membership.id || _id }
}

function fromLocation(doc: LocationDoc): Location {
  const { _id, ...location } = doc
  return { ...location, id: location.id || _id }
}

function fromCampaign(doc: CampaignDoc): Campaign {
  const { _id, ...campaign } = doc
  return { ...campaign, id: campaign.id || _id }
}

function fromCatalog(doc: CatalogDoc): CatalogItem {
  const { _id, ...item } = doc
  return normalizeCatalogItem({ ...item, id: item.id || _id })
}

function fromPhoto(doc: PhotoDoc): CatalogPhoto {
  return {
    id: doc.id || doc._id,
    bakeryId: doc.bakeryId,
    contentType: doc.contentType,
    byteSize: doc.byteSize,
    createdAt: doc.createdAt,
  }
}

function fromSales(doc: SalesDoc): SalesRow {
  const { _id, ...row } = doc
  return { ...row, id: row.id || _id }
}

function fromRequest(doc: RequestDoc): ShopRequest {
  const { _id, ...request } = doc
  return { ...request, id: request.id || _id }
}

function fromInvoice(doc: InvoiceDoc): Invoice {
  const { _id, ...invoice } = doc
  return { ...invoice, id: invoice.id || _id }
}

function fromIngredient(doc: IngredientDoc): Ingredient {
  const { _id, ...ingredient } = doc
  return { ...ingredient, id: ingredient.id || _id }
}

function fromRecipe(doc: RecipeDoc): Recipe {
  const { _id, ...recipe } = doc
  return { ...recipe, id: recipe.id || _id }
}

function fromInventoryEvent(doc: InventoryEventDoc): InventoryEvent {
  const { _id, ...event } = doc
  return { ...event, id: event.id || _id }
}

type StringIdDoc = Document & { _id: string }

export class MongoWorkspaceStore implements WorkspaceStore {
  constructor(private readonly db: Db) {}

  private collection(name: string) {
    return this.db.collection<StringIdDoc>(name)
  }

  async ensureIndexes(): Promise<void> {
    await Promise.all([
      this.collection('memberships').createIndex({ bakeryId: 1, userId: 1 }, { unique: true }),
      this.collection('memberships').createIndex({ userId: 1 }),
      this.collection('locations').createIndex({ bakeryId: 1 }),
      this.collection('campaigns').createIndex({ bakeryId: 1, updatedAt: -1 }),
      this.collection('bakeries').createIndex({ updatedAt: -1 }),
      this.collection('catalog').createIndex({ bakeryId: 1, name: 1 }),
      this.collection('photos').createIndex({ bakeryId: 1, createdAt: -1 }),
      this.collection('sales').createIndex({ bakeryId: 1, soldOn: -1 }),
      this.collection('bakeries').createIndex({ 'storefront.slug': 1 }, { unique: true, sparse: true }),
      this.collection('requests').createIndex({ bakeryId: 1, createdAt: -1 }),
      this.collection('invoices').createIndex({ bakeryId: 1, createdAt: -1 }),
      this.collection('invoices').createIndex({ requestId: 1 }, { unique: true }),
      this.collection('ingredients').createIndex({ bakeryId: 1, name: 1 }),
      this.collection('recipes').createIndex({ bakeryId: 1, catalogItemId: 1 }, { unique: true }),
      this.collection('inventoryEvents').createIndex({ bakeryId: 1, createdAt: -1 }),
    ])
  }

  async findMembershipsByUser(userId: string): Promise<Membership[]> {
    const docs = await this.collection('memberships').find({ userId }).toArray() as MembershipDoc[]
    return docs.map(fromMembership)
  }

  async findMembership(userId: string, bakeryId: string): Promise<Membership | null> {
    const doc = await this.collection('memberships').findOne({ userId, bakeryId }) as MembershipDoc | null
    return doc ? fromMembership(doc) : null
  }

  async getBakery(bakeryId: string): Promise<Bakery | null> {
    const doc = await this.collection('bakeries').findOne({ id: bakeryId }) as BakeryDoc | null
    return doc ? normalizeBakery(fromBakery(doc)) : null
  }

  async findBakeryBySlug(slug: string): Promise<Bakery | null> {
    const doc = await this.collection('bakeries').findOne({ 'storefront.slug': slug }) as BakeryDoc | null
    if (doc) return normalizeBakery(fromBakery(doc))
    const docs = await this.collection('bakeries').find({}).toArray() as BakeryDoc[]
    return docs.map((entry) => normalizeBakery(fromBakery(entry))).find((bakery) => bakery.storefront.slug === slug) ?? null
  }

  async updateStorefront(bakeryId: string, storefront: StorefrontSettings, now: string) {
    const bakery = await this.getBakery(bakeryId)
    if (!bakery) {
      throw new Error('Bakery missing from Mongo store.')
    }
    const updated = { ...bakery, storefront, updatedAt: now }
    await this.collection('bakeries').updateOne({ id: bakeryId }, { $set: updated })
    return updated
  }

  async listLocations(bakeryId: string): Promise<Location[]> {
    const docs = await this.collection('locations').find({ bakeryId }).toArray() as LocationDoc[]
    return docs.map(fromLocation)
  }

  async listCampaigns(bakeryId: string): Promise<Campaign[]> {
    const docs = await this.collection('campaigns').find({ bakeryId }).sort({ updatedAt: -1 }).toArray() as CampaignDoc[]
    return docs.map(fromCampaign)
  }

  async getCampaign(campaignId: string): Promise<Campaign | null> {
    const doc = await this.collection('campaigns').findOne({ id: campaignId }) as CampaignDoc | null
    return doc ? fromCampaign(doc) : null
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
    const locations: Location[] = input.locations.map((location) => ({
      id: randomUUID(),
      bakeryId: bakery.id,
      name: location.name,
      city: location.city,
      region: location.region,
      createdAt: now,
      updatedAt: now,
    }))

    await this.collection('bakeries').insertOne({ _id: bakery.id, ...bakery })
    await this.collection('memberships').insertOne({ _id: membership.id, ...membership })
    if (locations.length > 0) {
      await this.collection('locations').insertMany(locations.map((location) => ({ _id: location.id, ...location })))
    }
    return { bakery, membership, locations }
  }

  async updateBakery(bakeryId: string, input: OnboardingInput, now: string) {
    const bakery = await this.getBakery(bakeryId)
    if (!bakery) {
      throw new Error('Bakery missing from Mongo store.')
    }
    const updated: Bakery = {
      ...bakery,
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
    await this.collection('bakeries').updateOne({ id: bakeryId }, { $set: updated })
    await this.collection('locations').deleteMany({ bakeryId })
    const locations: Location[] = input.locations.map((location) => ({
      id: randomUUID(),
      bakeryId,
      name: location.name,
      city: location.city,
      region: location.region,
      createdAt: now,
      updatedAt: now,
    }))
    if (locations.length > 0) {
      await this.collection('locations').insertMany(locations.map((location) => ({ _id: location.id, ...location })))
    }
    return { bakery: updated, locations }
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
    await this.collection('campaigns').insertOne({ _id: campaign.id, ...campaign })
    return campaign
  }

  async updateCampaign(campaignId: string, title: string, detail: string, now: string) {
    const campaign = await this.getCampaign(campaignId)
    if (!campaign) {
      throw new Error('Campaign missing from Mongo store.')
    }
    const updated = { ...campaign, title, detail, status: 'draft' as const, updatedAt: now }
    await this.collection('campaigns').updateOne({ id: campaignId }, { $set: updated })
    return updated
  }

  async updateCampaignStatus(campaignId: string, status: Campaign['status'], now: string) {
    const campaign = await this.getCampaign(campaignId)
    if (!campaign) {
      throw new Error('Campaign missing from Mongo store.')
    }
    const updated = { ...campaign, status, updatedAt: now }
    await this.collection('campaigns').updateOne({ id: campaignId }, { $set: updated })
    return updated
  }

  async listCatalog(bakeryId: string): Promise<CatalogItem[]> {
    const docs = await this.collection('catalog').find({ bakeryId }).sort({ name: 1 }).toArray() as CatalogDoc[]
    return docs.map(fromCatalog)
  }

  async getCatalogItem(itemId: string): Promise<CatalogItem | null> {
    const doc = await this.collection('catalog').findOne({ id: itemId }) as CatalogDoc | null
    return doc ? fromCatalog(doc) : null
  }

  async createCatalogItem(bakeryId: string, input: CatalogItemInput, now: string) {
    const item = normalizeCatalogItem({
      id: randomUUID(),
      bakeryId,
      ...input,
      createdAt: now,
      updatedAt: now,
    } as CatalogItem)
    await this.collection('catalog').insertOne({ _id: item.id, ...item })
    return item
  }

  async updateCatalogItem(itemId: string, input: CatalogItemInput, now: string) {
    const item = await this.getCatalogItem(itemId)
    if (!item) {
      throw new Error('Catalog item missing from Mongo store.')
    }
    const updated = normalizeCatalogItem({ ...item, ...input, updatedAt: now })
    await this.collection('catalog').updateOne({ id: itemId }, { $set: updated })
    return updated
  }

  async listPhotos(bakeryId: string): Promise<CatalogPhoto[]> {
    const docs = await this.collection('photos').find({ bakeryId }).sort({ createdAt: -1 }).toArray() as PhotoDoc[]
    return docs.map(fromPhoto)
  }

  async getPhoto(photoId: string): Promise<CatalogPhoto | null> {
    const doc = await this.collection('photos').findOne({ id: photoId }) as PhotoDoc | null
    return doc ? fromPhoto(doc) : null
  }

  async getPhotoBytes(photoId: string): Promise<{ photo: CatalogPhoto; bytes: Uint8Array } | null> {
    const doc = await this.collection('photos').findOne({ id: photoId }) as PhotoDoc | null
    if (!doc) return null
    return { photo: fromPhoto(doc), bytes: Uint8Array.from(doc.bytes.buffer) }
  }

  async createPhoto(bakeryId: string, upload: CatalogPhotoUpload, now: string) {
    const photo: CatalogPhoto = {
      id: randomUUID(),
      bakeryId,
      contentType: upload.contentType,
      byteSize: upload.bytes.byteLength,
      createdAt: now,
    }
    await this.collection('photos').insertOne({
      _id: photo.id,
      ...photo,
      bytes: new Binary(Buffer.from(upload.bytes)),
    })
    return photo
  }

  async listSales(bakeryId: string): Promise<SalesRow[]> {
    const docs = await this.collection('sales').find({ bakeryId }).sort({ soldOn: -1 }).toArray() as SalesDoc[]
    return docs.map(fromSales)
  }

  async importSales(bakeryId: string, rows: Array<Omit<SalesRow, 'id' | 'bakeryId' | 'importedAt'>>, now: string) {
    const imported: SalesRow[] = rows.map((row) => ({
      id: randomUUID(),
      bakeryId,
      ...row,
      importedAt: now,
    }))
    if (imported.length > 0) {
      await this.collection('sales').insertMany(imported.map((row) => ({ _id: row.id, ...row })))
    }
    return imported
  }

  async listRequests(bakeryId: string): Promise<ShopRequest[]> {
    const docs = await this.collection('requests').find({ bakeryId }).sort({ createdAt: -1 }).toArray() as RequestDoc[]
    return docs.map(fromRequest)
  }

  async getRequest(requestId: string): Promise<ShopRequest | null> {
    const doc = await this.collection('requests').findOne({ id: requestId }) as RequestDoc | null
    return doc ? fromRequest(doc) : null
  }

  async createRequest(request: ShopRequest): Promise<ShopRequest> {
    await this.collection('requests').insertOne({ _id: request.id, ...request })
    return request
  }

  async updateRequestStatus(requestId: string, status: RequestStatus, now: string) {
    const request = await this.getRequest(requestId)
    if (!request) {
      throw new Error('Request missing from Mongo store.')
    }
    const updated = { ...request, status, updatedAt: now }
    await this.collection('requests').updateOne({ id: requestId }, { $set: updated })
    return updated
  }

  async listInvoices(bakeryId: string): Promise<Invoice[]> {
    const docs = await this.collection('invoices').find({ bakeryId }).sort({ createdAt: -1 }).toArray() as InvoiceDoc[]
    return docs.map(fromInvoice)
  }

  async getInvoice(invoiceId: string): Promise<Invoice | null> {
    const doc = await this.collection('invoices').findOne({ id: invoiceId }) as InvoiceDoc | null
    return doc ? fromInvoice(doc) : null
  }

  async getInvoiceByRequest(requestId: string): Promise<Invoice | null> {
    const doc = await this.collection('invoices').findOne({ requestId }) as InvoiceDoc | null
    return doc ? fromInvoice(doc) : null
  }

  async createInvoice(invoice: Invoice): Promise<Invoice> {
    await this.collection('invoices').insertOne({ _id: invoice.id, ...invoice })
    return invoice
  }

  async updateInvoice(invoice: Invoice): Promise<Invoice> {
    await this.collection('invoices').updateOne({ id: invoice.id }, { $set: invoice })
    return invoice
  }

  async listIngredients(bakeryId: string): Promise<Ingredient[]> {
    const docs = await this.collection('ingredients').find({ bakeryId }).sort({ name: 1 }).toArray() as IngredientDoc[]
    return docs.map(fromIngredient)
  }

  async getIngredient(ingredientId: string): Promise<Ingredient | null> {
    const doc = await this.collection('ingredients').findOne({ id: ingredientId }) as IngredientDoc | null
    return doc ? fromIngredient(doc) : null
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
    await this.collection('ingredients').insertOne({ _id: ingredient.id, ...ingredient })
    return ingredient
  }

  async updateIngredient(ingredient: Ingredient): Promise<Ingredient> {
    await this.collection('ingredients').updateOne({ id: ingredient.id }, { $set: ingredient })
    return ingredient
  }

  async listRecipes(bakeryId: string): Promise<Recipe[]> {
    const docs = await this.collection('recipes').find({ bakeryId }).sort({ catalogItemName: 1 }).toArray() as RecipeDoc[]
    return docs.map(fromRecipe)
  }

  async getRecipe(recipeId: string): Promise<Recipe | null> {
    const doc = await this.collection('recipes').findOne({ id: recipeId }) as RecipeDoc | null
    return doc ? fromRecipe(doc) : null
  }

  async getRecipeByCatalogItem(bakeryId: string, catalogItemId: string): Promise<Recipe | null> {
    const doc = await this.collection('recipes').findOne({ bakeryId, catalogItemId }) as RecipeDoc | null
    return doc ? fromRecipe(doc) : null
  }

  async saveRecipe(recipe: Recipe): Promise<Recipe> {
    await this.collection('recipes').replaceOne({ id: recipe.id }, { _id: recipe.id, ...recipe }, { upsert: true })
    return recipe
  }

  async listInventoryEvents(bakeryId: string): Promise<InventoryEvent[]> {
    const docs = await this.collection('inventoryEvents').find({ bakeryId }).sort({ createdAt: -1 }).toArray() as InventoryEventDoc[]
    return docs.map(fromInventoryEvent)
  }

  async createInventoryEvent(event: InventoryEvent): Promise<InventoryEvent> {
    await this.collection('inventoryEvents').insertOne({ _id: event.id, ...event })
    return event
  }
}

let indexesReady: Promise<void> | null = null

export async function getMongoWorkspaceStore(): Promise<MongoWorkspaceStore> {
  const store = new MongoWorkspaceStore(await getMongoDb())
  if (!indexesReady) {
    indexesReady = store.ensureIndexes()
  }
  await indexesReady
  return store
}
