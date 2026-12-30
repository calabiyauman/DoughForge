import { randomUUID } from 'crypto'
import { isDeepStrictEqual } from 'node:util'
import { Binary, type ClientSession, type Db, type Document, type Filter } from 'mongodb'
import { BAKERY_CONTROLS, openMemberships, publicBakery, suspendedIds } from '@/lib/admin/suspension'
import { WorkspaceValidationError } from '@/lib/workspace/errors'
import { getMongoDb } from '@/lib/workspace/mongo'
import { completeWrite, duplicateInsertIndexes, ignoreSuccessfulWriteConcern, isSuccessfulWriteConcernQuirk } from '@/lib/workspace/mongoWrite'
import type { WorkspaceStore } from '@/lib/workspace/store'
import { analyticsEventIsRetained, analyticsRetentionCutoffIso } from '@/lib/workspace/analytics'
import { applyInventoryDelta, STOCK_CHANGED } from '@/lib/workspace/inventory'
import { reconcileLocations } from '@/lib/workspace/locations'
import { canAutoConfirmFixed, capacityCheckedRequest, requestFitsCapacity, requestFitsDailyLimit } from '@/lib/workspace/capacity'
import { buildInvoiceFromRequest } from '@/lib/workspace/invoices'
import { DEFAULT_BAKERY_ADS, defaultStorefront, normalizeBakery, normalizeCatalogItem, normalizeShopRequest, PRODUCT_CHANGED } from '@/lib/workspace/profile'
import { OWNER_ONLY_COLLECTIONS, TENANT_COLLECTIONS } from '@/lib/workspace/tenantCollections'
import type { AdSpendRecord, AiContextImportRecord, AnalyticsEvent, Bakery, BakeryAdsSettings, BakeryPaymentHandles, BakeryTenantRestoreSnapshot, Campaign, CampaignPlan, CatalogItem, CatalogItemInput, CatalogPhoto, CatalogPhotoUpload, Idea, Ingredient, IngredientInput, InventoryEvent, Invoice, Location, Membership, OnboardingInput, Recipe, ReminderAnswer, RequestStatus, SalesRow, ShopRequest, StorefrontSettings } from '@/lib/workspace/types'

type BakeryDoc = Bakery & { _id: string; businessSettings?: unknown; bakerySpecialties?: unknown; setupGuide?: unknown; googlePlaceId?: unknown; orderCapacityVersion?: number }
type MembershipDoc = Membership & { _id: string }
type LocationDoc = Location & { _id: string }
type CampaignDoc = Campaign & { _id: string }
type IdeaDoc = Idea & { _id: string }
type ReminderAnswerDoc = ReminderAnswer & { _id: string }
type CatalogDoc = CatalogItem & { _id: string; orderCapacityVersion?: number }
type PhotoDoc = CatalogPhoto & { _id: string; bytes: Binary }
type SalesDoc = SalesRow & { _id: string }
type RequestDoc = ShopRequest & { _id: string }
type InvoiceDoc = Invoice & { _id: string }
type IngredientDoc = Ingredient & { _id: string }
type RecipeDoc = Recipe & { _id: string }
type InventoryEventDoc = InventoryEvent & { _id: string }
type AnalyticsEventDoc = AnalyticsEvent & { _id: string }
type AdSpendDoc = AdSpendRecord & { _id: string }
type AiContextImportDoc = AiContextImportRecord & { _id: string }

function fromBakery(doc: BakeryDoc): Bakery {
  // Private settings have a separate access check. Never spread them into snapshots or writes.
  const { _id, businessSettings: _privateSettings, bakerySpecialties: _privateSpecialties, setupGuide: _setupGuide, googlePlaceId: _googlePlaceId, orderCapacityVersion: _capacityVersion, ...bakery } = doc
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

function fromIdea(doc: IdeaDoc): Idea {
  const { _id, ...idea } = doc
  return { ...idea, id: idea.id || _id }
}

function fromReminderAnswer(doc: ReminderAnswerDoc): ReminderAnswer {
  const { _id, ...answer } = doc
  return { ...answer, id: answer.id || _id }
}

function fromCatalog(doc: CatalogDoc): CatalogItem {
  const { _id, orderCapacityVersion: _capacityVersion, ...item } = doc
  return normalizeCatalogItem({ ...item, id: item.id || _id })
}

// Lists and checks never need the picture itself, only its details.
const PHOTO_DETAILS = { projection: { bytes: 0 } }

function fromPhoto(doc: Omit<PhotoDoc, 'bytes'>): CatalogPhoto {
  return {
    id: doc.id || doc._id,
    bakeryId: doc.bakeryId,
    contentType: doc.contentType,
    byteSize: doc.byteSize,
    ...(doc.caption && { caption: doc.caption }),
    ...(doc.addedBy && { addedBy: doc.addedBy }),
    createdAt: doc.createdAt,
  }
}

function fromSales(doc: SalesDoc): SalesRow {
  const { _id, ...row } = doc
  return { ...row, id: row.id || _id }
}

function fromRequest(doc: RequestDoc): ShopRequest {
  const { _id, ...request } = doc
  return normalizeShopRequest({ ...request, id: request.id || _id })
}

function fromInvoice(doc: InvoiceDoc): Invoice {
  const { _id, ...invoice } = doc
  return { ...invoice, id: invoice.id || _id }
}

function fromIngredient(doc: IngredientDoc): Ingredient {
  const { _id, ...ingredient } = doc
  return { ...ingredient, id: ingredient.id || _id }
}

function unchangedIngredient({ name, unit, onHandQuantity, costPerUnitCents, createdAt, updatedAt }: Ingredient) {
  return { name, unit, onHandQuantity, costPerUnitCents, createdAt, updatedAt }
}

function fromRecipe(doc: RecipeDoc): Recipe {
  const { _id, ...recipe } = doc
  return { ...recipe, id: recipe.id || _id }
}

function fromInventoryEvent(doc: InventoryEventDoc): InventoryEvent {
  const { _id, ...event } = doc
  return { ...event, id: event.id || _id }
}

function fromAnalyticsEvent(doc: AnalyticsEventDoc): AnalyticsEvent {
  const { _id, ...event } = doc
  return { ...event, id: event.id || _id, bakeryId: event.bakeryId ?? null }
}

function fromAdSpend(doc: AdSpendDoc): AdSpendRecord {
  const { _id, ...record } = doc
  return { ...record, id: record.id || _id }
}

function fromAiContextImport(doc: AiContextImportDoc): AiContextImportRecord {
  const { _id, ...record } = doc
  return { ...record, id: record.id || _id }
}

type StringIdDoc = Document & { _id: string }


export class MongoWorkspaceStore implements WorkspaceStore {
  constructor(private readonly db: Db) {}

  private collection(name: string) {
    const raw = this.db.collection<StringIdDoc>(name)
    return {
      find: raw.find.bind(raw),
      findOne: raw.findOne.bind(raw),
      createIndex: raw.createIndex.bind(raw),
      insertOne: (doc: StringIdDoc) => completeWrite(raw.insertOne(doc)),
      insertMany: (docs: StringIdDoc[]) => completeWrite(raw.insertMany(docs)),
      updateOne: (...args: Parameters<typeof raw.updateOne>) => completeWrite(raw.updateOne(...args)),
      updateMany: (...args: Parameters<typeof raw.updateMany>) => completeWrite(raw.updateMany(...args)),
      deleteMany: (...args: Parameters<typeof raw.deleteMany>) => completeWrite(raw.deleteMany(...args)),
      deleteOne: (...args: Parameters<typeof raw.deleteOne>) => completeWrite(raw.deleteOne(...args)),
      replaceOne: (...args: Parameters<typeof raw.replaceOne>) => completeWrite(raw.replaceOne(...args)),
    }
  }

  async ensureIndexes(): Promise<void> {
    const indexes: Array<Promise<unknown>> = [
      this.collection('memberships').createIndex({ bakeryId: 1, userId: 1 }, { unique: true }),
      this.collection('memberships').createIndex({ userId: 1 }),
      this.collection('locations').createIndex({ bakeryId: 1 }),
      this.collection('campaigns').createIndex({ bakeryId: 1, updatedAt: -1 }),
      this.collection('ideas').createIndex({ bakeryId: 1, updatedAt: -1 }),
      this.collection('reminderAnswers').createIndex({ bakeryId: 1, key: 1 }, { unique: true }),
      this.collection('bakeries').createIndex({ updatedAt: -1 }),
      this.collection('catalog').createIndex({ bakeryId: 1, name: 1 }),
      this.collection('photos').createIndex({ bakeryId: 1, createdAt: -1 }),
      this.collection('sales').createIndex({ bakeryId: 1, soldOn: -1 }),
      this.collection('bakeries').createIndex({ 'storefront.slug': 1 }, { unique: true, sparse: true }),
      this.collection('requests').createIndex({ bakeryId: 1, createdAt: -1 }),
      this.collection('requests').createIndex({ bakeryId: 1, preferredDate: 1, fulfillment: 1, status: 1 }),
      this.collection('invoices').createIndex({ bakeryId: 1, createdAt: -1 }),
      this.collection('invoices').createIndex({ requestId: 1 }, { unique: true }),
      this.collection('ingredients').createIndex({ bakeryId: 1, name: 1 }),
      this.collection('recipes').createIndex({ bakeryId: 1, catalogItemId: 1 }, { unique: true }),
      this.collection('inventoryEvents').createIndex({ bakeryId: 1, createdAt: -1 }),
      this.collection('analyticsEvents').createIndex({ bakeryId: 1, createdAt: -1 }),
      this.collection('analyticsEvents').createIndex({ createdAt: -1 }),
      this.collection('adSpend').createIndex({ bakeryId: 1, spentOn: -1 }),
      this.collection('aiContextImports').createIndex({ bakeryId: 1, importedAt: -1 }),
    ]
    await Promise.all(indexes.map((pending) => pending.catch((error: unknown) => {
      if (isSuccessfulWriteConcernQuirk(error)) return
      throw error
    })))
  }

  async findMembershipsByUser(userId: string): Promise<Membership[]> {
    const docs = await this.collection('memberships').find({ userId }).toArray() as MembershipDoc[]
    return openMemberships(this.db, docs.map(fromMembership))
  }

  async findMembership(userId: string, bakeryId: string): Promise<Membership | null> {
    const doc = await this.collection('memberships').findOne({ userId, bakeryId }) as MembershipDoc | null
    return doc ? (await openMemberships(this.db, [fromMembership(doc)]))[0] : null
  }

  async listMembershipsByBakery(bakeryId: string): Promise<Membership[]> {
    const docs = await this.collection('memberships').find({ bakeryId }).sort({ createdAt: 1 }).toArray() as MembershipDoc[]
    return docs.map(fromMembership)
  }

  async getBakery(bakeryId: string): Promise<Bakery | null> {
    const doc = await this.collection('bakeries').findOne({ id: bakeryId }) as BakeryDoc | null
    return doc ? normalizeBakery(fromBakery(doc)) : null
  }

  async findBakeryBySlug(slug: string): Promise<Bakery | null> {
    const doc = await this.collection('bakeries').findOne({ 'storefront.slug': slug }) as BakeryDoc | null
    if (doc) return publicBakery(this.db, normalizeBakery(fromBakery(doc)))
    const docs = await this.collection('bakeries').find({}).toArray() as BakeryDoc[]
    const match = docs.map((entry) => normalizeBakery(fromBakery(entry))).find((bakery) => bakery.storefront.slug === slug)
    return match ? publicBakery(this.db, match) : null
  }

  async findBakeryForExistingOrder(slug: string): Promise<Bakery | null> {
    const doc = await this.collection('bakeries').findOne({ 'storefront.slug': slug }) as BakeryDoc | null
    const bakery = doc ? normalizeBakery(fromBakery(doc)) : (await this.collection('bakeries').find({}).toArray() as BakeryDoc[])
      .map(row => normalizeBakery(fromBakery(row))).find(row => row.storefront.slug === slug)
    if (!bakery) return null
    return (await suspendedIds(this.db, BAKERY_CONTROLS, [bakery.id])).has(bakery.id) ? null : bakery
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

  async setBakeryLogo(bakeryId: string, logoId: string, now: string) {
    await this.collection('bakeries').updateOne({ id: bakeryId }, { $set: { logoId, updatedAt: now } })
  }

  async setBakeryPayments(bakeryId: string, payments: BakeryPaymentHandles, now: string) {
    await completeWrite(this.collection('bakeries').updateOne({ id: bakeryId }, { $set: { payments, updatedAt: now } }))
  }

  async setBakeryChatButton(bakeryId: string, on: boolean, now: string) {
    await completeWrite(this.collection('bakeries').updateOne({ id: bakeryId }, { $set: { chatButton: on, updatedAt: now } }))
  }

  async updateBakeryAds(bakeryId: string, ads: BakeryAdsSettings, now: string) {
    const bakery = await this.getBakery(bakeryId)
    if (!bakery) {
      throw new Error('Bakery missing from Mongo store.')
    }
    const updated = { ...bakery, ads, updatedAt: now }
    await this.collection('bakeries').updateOne({ id: bakeryId }, { $set: updated })
    return updated
  }

  async listAdSpend(bakeryId: string): Promise<AdSpendRecord[]> {
    const docs = await this.collection('adSpend').find({ bakeryId }).sort({ spentOn: -1, createdAt: -1 }).toArray() as AdSpendDoc[]
    return docs.map(fromAdSpend)
  }

  async createAdSpend(record: AdSpendRecord): Promise<AdSpendRecord> {
    await this.collection('adSpend').insertOne({ _id: record.id, ...record })
    return record
  }

  async listAiContextImports(bakeryId: string): Promise<AiContextImportRecord[]> {
    const docs = await this.collection('aiContextImports').find({ bakeryId }).sort({ importedAt: -1 }).toArray() as AiContextImportDoc[]
    return docs.map(fromAiContextImport)
  }

  async saveAiContextImport(record: AiContextImportRecord): Promise<AiContextImportRecord> {
    await this.collection('aiContextImports').deleteMany({ bakeryId: record.bakeryId, provider: record.provider })
    await this.collection('aiContextImports').insertOne({ _id: record.id, ...record })
    return record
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
    const locations: Location[] = reconcileLocations(bakery.id, input.locations, [], now)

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
    const existing = await this.listLocations(bakeryId)
    const locations: Location[] = reconcileLocations(bakeryId, input.locations, existing, now)
    await this.collection('locations').deleteMany({ bakeryId })
    if (locations.length > 0) {
      await this.collection('locations').insertMany(locations.map((location) => ({ _id: location.id, ...location })))
    }
    return { bakery: updated, locations }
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
    await this.collection('campaigns').insertOne({ _id: campaign.id, ...campaign })
    return campaign
  }

  async updateCampaign(campaignId: string, title: string, detail: string, now: string, plan: Partial<CampaignPlan> = {}) {
    const campaign = await this.getCampaign(campaignId)
    if (!campaign) {
      throw new Error('Campaign missing from Mongo store.')
    }
    const updated = { ...campaign, ...plan, title, detail, status: 'draft' as const, updatedAt: now }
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

  async deleteCampaign(bakeryId: string, campaignId: string): Promise<void> {
    await this.collection('campaigns').deleteOne({ id: campaignId, bakeryId })
  }

  async listIdeas(bakeryId: string): Promise<Idea[]> {
    const docs = await this.collection('ideas').find({ bakeryId }).sort({ updatedAt: -1 }).toArray() as IdeaDoc[]
    return docs.map(fromIdea)
  }

  async getIdea(ideaId: string): Promise<Idea | null> {
    const doc = await this.collection('ideas').findOne({ id: ideaId }) as IdeaDoc | null
    return doc ? fromIdea(doc) : null
  }

  async saveIdea(idea: Idea): Promise<Idea> {
    await this.collection('ideas').replaceOne({ id: idea.id, bakeryId: idea.bakeryId }, { _id: idea.id, ...idea }, { upsert: true })
    return idea
  }

  async deleteIdea(bakeryId: string, ideaId: string): Promise<void> {
    await this.collection('ideas').deleteOne({ id: ideaId, bakeryId })
  }

  async listReminderAnswers(bakeryId: string): Promise<ReminderAnswer[]> {
    const docs = await this.collection('reminderAnswers').find({ bakeryId }).toArray() as ReminderAnswerDoc[]
    return docs.map(fromReminderAnswer)
  }

  async saveReminderAnswer(answer: ReminderAnswer): Promise<ReminderAnswer> {
    const { id, bakeryId, key, until, answeredAt } = answer
    await this.collection('reminderAnswers').updateOne({ bakeryId, key }, { $set: { until, answeredAt }, $setOnInsert: { _id: id, id, bakeryId, key } }, { upsert: true })
    return answer
  }

  async deleteReminderAnswers(bakeryId: string, keys: string[]): Promise<void> {
    if (keys.length) await this.collection('reminderAnswers').deleteMany({ bakeryId, key: { $in: keys } })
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

  async updateCatalogItem(itemId: string, input: CatalogItemInput, now: string, expected?: CatalogItem) {
    const doc = await this.db.collection<CatalogDoc>('catalog').findOne({ id: itemId })
    if (!doc) {
      throw new Error('Catalog item missing from Mongo store.')
    }
    const item = fromCatalog(doc)
    const updated = normalizeCatalogItem({ ...item, ...input, updatedAt: now })
    if (expected) {
      // Match the saved document itself: older ones lack fields that reads fill in.
      const result = isDeepStrictEqual(item, expected)
        && await this.db.collection<CatalogDoc>('catalog').updateOne(doc as Filter<CatalogDoc>, { $set: updated })
      if (!result || !result.matchedCount) throw new WorkspaceValidationError([PRODUCT_CHANGED])
      return updated
    }
    await this.collection('catalog').updateOne({ id: itemId }, { $set: updated })
    return updated
  }

  async listPhotos(bakeryId: string): Promise<CatalogPhoto[]> {
    const docs = await this.collection('photos').find({ bakeryId }, PHOTO_DETAILS).sort({ createdAt: -1 }).toArray() as PhotoDoc[]
    return docs.map(fromPhoto)
  }

  async getPhoto(photoId: string): Promise<CatalogPhoto | null> {
    const doc = await this.collection('photos').findOne({ id: photoId }, PHOTO_DETAILS) as PhotoDoc | null
    return doc ? fromPhoto(doc) : null
  }

  async getPhotoBytes(photoId: string): Promise<{ photo: CatalogPhoto; bytes: Uint8Array } | null> {
    const doc = await this.collection('photos').findOne({ id: photoId }) as PhotoDoc | null
    if (!doc) return null
    return { photo: fromPhoto(doc), bytes: Uint8Array.from(doc.bytes.buffer) }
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
    await this.collection('photos').insertOne({
      _id: photo.id,
      ...photo,
      bytes: new Binary(Buffer.from(upload.bytes)),
    })
    return photo
  }

  async updatePhotoCaption(photoId: string, caption: string): Promise<CatalogPhoto> {
    const photo = await this.getPhoto(photoId)
    if (!photo) throw new Error('Photo missing from Mongo store.')
    await this.collection('photos').updateOne({ id: photoId }, { $set: { caption } })
    return { ...photo, caption }
  }

  async deletePhoto(bakeryId: string, photoId: string): Promise<void> {
    await this.collection('photos').deleteOne({ id: photoId, bakeryId })
  }

  async listSales(bakeryId: string): Promise<SalesRow[]> {
    const docs = await this.collection('sales').find({ bakeryId }).sort({ soldOn: -1 }).toArray() as SalesDoc[]
    return docs.map(fromSales)
  }

  async importSales(bakeryId: string, rows: Array<Omit<SalesRow, 'id' | 'bakeryId' | 'importedAt'> & { id?: string }>, now: string) {
    const imported: SalesRow[] = rows.map((row) => ({
      ...row,
      id: row.id ?? randomUUID(),
      bakeryId,
      importedAt: now,
    }))
    if (imported.length === 0) return []
    try {
      // The always-present unique _id index arbitrates concurrent imports of the same sales.
      await this.db.collection<SalesDoc>('sales').insertMany(imported.map((row) => ({ _id: row.id, ...row })), { ordered: false })
      return imported
    } catch (error) {
      const taken = duplicateInsertIndexes(error)
      if (taken) return imported.filter((_, index) => !taken.has(index))
      if (isSuccessfulWriteConcernQuirk(error)) return imported
      throw error
    }
  }

  async setSalesLocation(bakeryId: string, importedAt: string, locationId: string): Promise<void> {
    await this.collection('sales').updateMany({ bakeryId, importedAt }, { $set: { locationId } })
  }

  async listRequests(bakeryId: string): Promise<ShopRequest[]> {
    const docs = await this.collection('requests').find({ bakeryId }).sort({ createdAt: -1 }).toArray() as RequestDoc[]
    return docs.map(fromRequest)
  }

  async listRequestsForDate(bakeryId: string, date: string): Promise<ShopRequest[]> {
    const docs = await this.collection('requests').find({ bakeryId, preferredDate: date }).toArray() as RequestDoc[]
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

  private async capacityTransaction<T>(bakeryId: string, date: string, work: (session: ClientSession) => Promise<T>): Promise<T> {
    const gates = this.db.collection<{ _id: string; bakeryId: string; revision: number }>('orderCapacityGates')
    const id = `${bakeryId}:${date}`
    // Create the gate before starting the transaction. Competing upserts may race.
    try {
      await gates.updateOne({ _id: id }, { $setOnInsert: { bakeryId, revision: 0 } }, { upsert: true })
    } catch (error) {
      if (!error || typeof error !== 'object' || !('code' in error) || error.code !== 11000) throw error
    }
    const session = this.db.client.startSession()
    let value: T | undefined
    try {
      await session.withTransaction(async () => {
        // Every capacity-increasing request for a bakery/date writes this same document.
        // A conflicting transaction is retried by MongoDB before it can commit.
        const gate = await gates.updateOne({ _id: id, bakeryId }, { $inc: { revision: 1 } }, { session })
        if (!gate.matchedCount) throw new WorkspaceValidationError(['Availability changed. Please try again.'])
        value = await work(session)
      }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } })
      if (value === undefined) throw new Error('Capacity transaction did not complete.')
      return value
    } finally {
      await session.endSession()
    }
  }

  private async lockCapacitySettings(bakeryId: string, itemIds: string[], session: ClientSession): Promise<void> {
    // Product edits and shop-limit changes write these documents too. Touching them
    // makes a concurrent settings change conflict with this transaction's snapshot.
    const bakery = await this.db.collection<BakeryDoc>('bakeries').updateOne({ id: bakeryId }, { $inc: { orderCapacityVersion: 1 } }, { session })
    if (!bakery.matchedCount) throw new WorkspaceValidationError(['This bakery is no longer available.'])
    for (const id of new Set(itemIds)) {
      const item = await this.db.collection<CatalogDoc>('catalog').updateOne({ id, bakeryId }, { $inc: { orderCapacityVersion: 1 } }, { session })
      if (!item.matchedCount) throw new WorkspaceValidationError(['A product changed. Reload the shop and review your request.'])
    }
  }

  async createCapacityManagedRequest(request: ShopRequest, expectedCatalog: CatalogItem[], allowWaitlist: boolean, displayedPricesMatch: boolean, expectedBakery: Bakery): Promise<ShopRequest> {
    return this.capacityTransaction(request.bakeryId, request.preferredDate, async session => {
      await this.lockCapacitySettings(request.bakeryId, request.items.map(item => item.catalogItemId), session)
      const catalog = (await this.db.collection<CatalogDoc>('catalog').find({ bakeryId: request.bakeryId }, { session }).toArray()).map(fromCatalog)
      const existing = (await this.db.collection<RequestDoc>('requests').find({ bakeryId: request.bakeryId, preferredDate: request.preferredDate }, { session }).toArray()).map(fromRequest)
      const bakery = await this.db.collection<BakeryDoc>('bakeries').findOne({ id: request.bakeryId }, { session })
      if (!bakery) throw new WorkspaceValidationError(['This bakery is no longer available.'])
      const currentBakery = normalizeBakery(fromBakery(bakery))
      if (!isDeepStrictEqual(currentBakery.storefront, expectedBakery.storefront) || currentBakery.timezone !== expectedBakery.timezone || currentBakery.onboardingComplete !== expectedBakery.onboardingComplete) {
        throw new WorkspaceValidationError(['Shop settings changed. Reload the shop and review your request.'])
      }
      const dailyLimit = bakery.storefront.dailyItemLimits?.[request.locationId] ?? 0
      const autoConfirm = displayedPricesMatch && canAutoConfirmFixed(request, catalog, bakery.storefront.autoConfirmFixed === true)
      const stored = capacityCheckedRequest(request, catalog, expectedCatalog, existing, allowWaitlist, dailyLimit, autoConfirm)
      await this.db.collection<RequestDoc>('requests').insertOne({ _id: stored.id, ...stored }, { session })
      if (stored.status === 'confirmed') {
        const invoice = buildInvoiceFromRequest(currentBakery, stored, stored.createdAt, randomUUID())
        await this.db.collection<InvoiceDoc>('invoices').insertOne({ _id: invoice.id, ...invoice }, { session })
      }
      return stored
    })
  }

  async promoteCapacityManagedRequest(request: ShopRequest, now: string): Promise<ShopRequest> {
    return this.capacityTransaction(request.bakeryId, request.preferredDate, async session => {
      await this.lockCapacitySettings(request.bakeryId, request.items.map(item => item.catalogItemId), session)
      const requests = this.db.collection<RequestDoc>('requests')
      const doc = await requests.findOne({ id: request.id, bakeryId: request.bakeryId }, { session })
      const current = doc && fromRequest(doc)
      if (!current || current.status !== 'waitlisted' || !isDeepStrictEqual(current, normalizeShopRequest(request))) {
        throw new WorkspaceValidationError(['This order changed. Check its current status.'])
      }
      const catalog = (await this.db.collection<CatalogDoc>('catalog').find({ bakeryId: request.bakeryId }, { session }).toArray()).map(fromCatalog)
      const existing = (await requests.find({ bakeryId: request.bakeryId, preferredDate: request.preferredDate }, { session }).toArray()).map(fromRequest)
      const bakery = await this.db.collection<BakeryDoc>('bakeries').findOne({ id: request.bakeryId }, { session })
      const dailyLimit = bakery?.storefront.dailyItemLimits?.[request.locationId] ?? 0
      if (!requestFitsCapacity(catalog, existing, current) || !requestFitsDailyLimit(current, existing, dailyLimit)) throw new WorkspaceValidationError(['That waitlisted request still does not fit remaining capacity.'])
      const changed = await requests.updateOne({ id: current.id, bakeryId: current.bakeryId, status: 'waitlisted', updatedAt: current.updatedAt }, { $set: { status: 'requested', updatedAt: now } }, { session })
      if (!changed.matchedCount) throw new WorkspaceValidationError(['This order changed. Check its current status.'])
      return { ...current, status: 'requested', updatedAt: now }
    })
  }

  async updateRequestPickupWindow(request: ShopRequest, window: string, now: string): Promise<ShopRequest> {
    const changed = await this.db.collection<RequestDoc>('requests').findOneAndUpdate(
      { id: request.id, bakeryId: request.bakeryId, status: request.status, updatedAt: request.updatedAt, preferredDate: request.preferredDate, locationId: request.locationId, pickupWindow: request.pickupWindow || { $in: ['', null] } } as Filter<RequestDoc>,
      { $set: { pickupWindow: window, updatedAt: now } }, { returnDocument: 'after' }
    )
    if (!changed) throw new WorkspaceValidationError(['This order changed. Refresh and try again.'])
    return fromRequest(changed)
  }

  async updateRequestStatus(requestId: string, status: RequestStatus, now: string, expected?: ShopRequest) {
    if (expected) {
      // Orders saved before locations existed have no locationId; reads turn that into ''.
      const { bakeryId, createdAt, updatedAt, preferredDate, fulfillment, locationId, items } = expected
      const changed = await this.db.collection<RequestDoc>('requests').findOneAndUpdate(
        { id: requestId, bakeryId, status: expected.status, createdAt, updatedAt, preferredDate, fulfillment, locationId: locationId || { $in: ['', null] }, items } as Filter<RequestDoc>,
        { $set: { status, updatedAt: now } }, { returnDocument: 'after' }
      )
      if (!changed) throw new WorkspaceValidationError(['This order changed. Check its current status.'])
      return fromRequest(changed)
    }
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

  async updateIngredient(ingredient: Ingredient, expected?: Ingredient, event?: InventoryEvent): Promise<Ingredient> {
    if (expected) {
      // Same order as recordInventoryEvent: never a stock change without its event.
      if (event) await this.collection('inventoryEvents').insertOne({ _id: event.id, ...event })
      const { id, bakeryId } = ingredient
      const result = await this.db.collection<IngredientDoc>('ingredients').updateOne(
        { id, bakeryId, ...unchangedIngredient(expected) },
        { $set: ingredient }
      )
      if (!result.matchedCount) {
        if (event) await this.collection('inventoryEvents').deleteOne({ _id: event.id, bakeryId })
        throw new WorkspaceValidationError(['This ingredient changed. Check its current stock.'])
      }
      return ingredient
    }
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

  async saveRecipe(recipe: Recipe, { createOnly, expected }: { createOnly?: boolean; expected?: Recipe } = {}): Promise<Recipe> {
    if (createOnly) {
      // The unique bakeryId + catalogItemId index arbitrates concurrent creates.
      try {
        await this.collection('recipes').insertOne({ _id: recipe.id, ...recipe })
      } catch (error) {
        if ((error as { code?: number })?.code === 11000) throw new WorkspaceValidationError(['This product already has a recipe.'])
        throw error
      }
      return recipe
    }
    if (expected) {
      const { yieldQuantity, ingredients, notes, createdAt, updatedAt } = expected
      const result = await this.db.collection<RecipeDoc>('recipes').updateOne(
        { id: recipe.id, bakeryId: recipe.bakeryId, yieldQuantity, ingredients, notes, createdAt, updatedAt }, { $set: recipe }
      )
      if (!result.matchedCount) throw new WorkspaceValidationError(['This recipe changed. Check its current ingredients.'])
      return recipe
    }
    await this.collection('recipes').replaceOne({ id: recipe.id }, { _id: recipe.id, ...recipe }, { upsert: true })
    return recipe
  }

  async listInventoryEvents(bakeryId: string): Promise<InventoryEvent[]> {
    const docs = await this.collection('inventoryEvents').find({ bakeryId }).sort({ createdAt: -1 }).toArray() as InventoryEventDoc[]
    return docs.map(fromInventoryEvent)
  }

  async recordInventoryEvent(event: InventoryEvent, expected?: Ingredient): Promise<Ingredient> {
    // Two collections without a transaction. The event goes first, so an interruption
    // can leave an event without its stock change but never stock without an event.
    await this.collection('inventoryEvents').insertOne({ _id: event.id, ...event })
    const updated = await this.db.collection<IngredientDoc>('ingredients').findOneAndUpdate(
      {
        id: event.ingredientId, bakeryId: event.bakeryId,
        ...(event.kind === 'waste' && { onHandQuantity: { $gte: event.quantity } }),
        ...(expected && unchangedIngredient(expected)),
      },
      { $inc: { onHandQuantity: applyInventoryDelta(0, event.kind, event.quantity) }, $set: { updatedAt: event.createdAt } },
      { returnDocument: 'after' }
    )
    if (!updated) {
      await this.collection('inventoryEvents').deleteOne({ _id: event.id, bakeryId: event.bakeryId })
      throw new WorkspaceValidationError([STOCK_CHANGED])
    }
    return fromIngredient(updated)
  }

  async createAnalyticsEvent(event: AnalyticsEvent): Promise<AnalyticsEvent> {
    await this.pruneExpiredAnalyticsEvents(analyticsRetentionCutoffIso())
    if (analyticsEventIsRetained(event.createdAt, analyticsRetentionCutoffIso())) {
      await ignoreSuccessfulWriteConcern(
        this.collection('analyticsEvents').insertOne({ _id: event.id, ...event }),
        undefined
      )
    }
    return event
  }

  async listBakeryAnalyticsEvents(bakeryId: string): Promise<AnalyticsEvent[]> {
    await this.pruneExpiredAnalyticsEvents(analyticsRetentionCutoffIso())
    const docs = await this.collection('analyticsEvents').find({ bakeryId }).sort({ createdAt: -1 }).toArray() as AnalyticsEventDoc[]
    return docs.map(fromAnalyticsEvent)
  }

  async listPlatformAnalyticsEvents(): Promise<AnalyticsEvent[]> {
    await this.pruneExpiredAnalyticsEvents(analyticsRetentionCutoffIso())
    const docs = await this.collection('analyticsEvents').find({ bakeryId: null }).sort({ createdAt: -1 }).toArray() as AnalyticsEventDoc[]
    return docs.map(fromAnalyticsEvent)
  }

  async pruneExpiredAnalyticsEvents(cutoffIso: string): Promise<void> {
    await ignoreSuccessfulWriteConcern(
      this.collection('analyticsEvents').deleteMany({ createdAt: { $lt: cutoffIso } }),
      undefined
    )
  }

  async deleteBakeryTenant(bakeryId: string): Promise<{ removedMemberships: number }> {
    const bakery = await this.getBakery(bakeryId)
    if (!bakery) {
      throw new Error('Bakery missing from Mongo store.')
    }
    const memberships = await this.listMembershipsByBakery(bakeryId)
    for (const name of [...TENANT_COLLECTIONS, ...OWNER_ONLY_COLLECTIONS]) {
      await ignoreSuccessfulWriteConcern(this.collection(name).deleteMany({ bakeryId }), undefined)
    }
    await ignoreSuccessfulWriteConcern(this.collection('bakeries').deleteOne({ id: bakeryId }), undefined)
    return { removedMemberships: memberships.length }
  }

  async replaceBakeryTenant(bakeryId: string, snapshot: BakeryTenantRestoreSnapshot): Promise<void> {
    const bakery = await this.getBakery(bakeryId)
    if (!bakery || snapshot.bakery.id !== bakeryId) {
      throw new Error('Bakery missing from Mongo store.')
    }
    const existingPhotos = await this.collection('photos').find({ bakeryId }).toArray() as PhotoDoc[]
    const bytesById = new Map(existingPhotos.map((photo) => [photo.id || photo._id, photo.bytes]))
    for (const name of TENANT_COLLECTIONS) {
      await ignoreSuccessfulWriteConcern(this.collection(name).deleteMany({ bakeryId }), undefined)
    }
    await ignoreSuccessfulWriteConcern(
      this.collection('bakeries').updateOne({ id: bakeryId }, { $set: { ...snapshot.bakery, id: bakeryId } }),
      undefined
    )
    if (snapshot.memberships.length > 0) {
      await this.collection('memberships').insertMany(snapshot.memberships.map((membership) => ({ _id: membership.id, ...membership, bakeryId })))
    }
    if (snapshot.locations.length > 0) {
      await this.collection('locations').insertMany(snapshot.locations.map((location) => ({ _id: location.id, ...location, bakeryId })))
    }
    if (snapshot.campaigns.length > 0) {
      await this.collection('campaigns').insertMany(snapshot.campaigns.map((campaign) => ({ _id: campaign.id, ...campaign, bakeryId })))
    }
    if (snapshot.ideas.length > 0) {
      await this.collection('ideas').insertMany(snapshot.ideas.map((idea) => ({ _id: idea.id, ...idea, bakeryId })))
    }
    if (snapshot.reminderAnswers.length > 0) {
      await this.collection('reminderAnswers').insertMany(snapshot.reminderAnswers.map((answer) => ({ _id: answer.id, ...answer, bakeryId })))
    }
    if (snapshot.catalog.length > 0) {
      await this.collection('catalog').insertMany(snapshot.catalog.map((item) => ({ _id: item.id, ...normalizeCatalogItem({ ...item, bakeryId }) })))
    }
    const photosToKeep = snapshot.photos.flatMap((photo) => {
      const bytes = bytesById.get(photo.id)
      return bytes ? [{ _id: photo.id, ...photo, bakeryId, bytes }] : []
    })
    if (photosToKeep.length > 0) {
      await this.collection('photos').insertMany(photosToKeep)
    }
    if (snapshot.sales.length > 0) {
      await this.collection('sales').insertMany(snapshot.sales.map((row) => ({ _id: row.id, ...row, bakeryId })))
    }
    if (snapshot.requests.length > 0) {
      await this.collection('requests').insertMany(snapshot.requests.map((request) => ({ _id: request.id, ...normalizeShopRequest({ ...request, bakeryId }) })))
    }
    if (snapshot.invoices.length > 0) {
      await this.collection('invoices').insertMany(snapshot.invoices.map((invoice) => ({ _id: invoice.id, ...invoice, bakeryId })))
    }
    if (snapshot.ingredients.length > 0) {
      await this.collection('ingredients').insertMany(snapshot.ingredients.map((ingredient) => ({ _id: ingredient.id, ...ingredient, bakeryId })))
    }
    if (snapshot.recipes.length > 0) {
      await this.collection('recipes').insertMany(snapshot.recipes.map((recipe) => ({ _id: recipe.id, ...recipe, bakeryId })))
    }
    if (snapshot.inventoryEvents.length > 0) {
      await this.collection('inventoryEvents').insertMany(snapshot.inventoryEvents.map((event) => ({ _id: event.id, ...event, bakeryId })))
    }
    if (snapshot.analyticsEvents.length > 0) {
      await this.collection('analyticsEvents').insertMany(snapshot.analyticsEvents.map((event) => ({ _id: event.id, ...event, bakeryId })))
    }
    const adSpend = snapshot.adSpend ?? []
    if (adSpend.length > 0) {
      await this.collection('adSpend').insertMany(adSpend.map((record) => ({ _id: record.id, ...record, bakeryId })))
    }
    const aiContextImports = snapshot.aiContextImports ?? []
    if (aiContextImports.length > 0) {
      await this.collection('aiContextImports').insertMany(aiContextImports.map((record) => ({ _id: record.id, ...record, bakeryId })))
    }
  }
}

let indexesReady: Promise<void> | null = null

export async function getMongoWorkspaceStore(): Promise<MongoWorkspaceStore> {
  const store = new MongoWorkspaceStore(await getMongoDb())
  if (!indexesReady) {
    indexesReady = store.ensureIndexes().catch((error: unknown) => {
      indexesReady = null
      throw error
    })
  }
  await indexesReady
  return store
}
