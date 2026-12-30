import type { Db } from 'mongodb'
import { bakeryConnections } from '@/lib/connections/server'
import { roleAllows } from './authorization'
import { WorkspaceAuthError, WorkspaceForbiddenError, WorkspaceNotFoundError } from './errors'
import { getMongoDb } from './mongo'
import { completeWrite } from './mongoWrite'
import { changeSetup, isSetupStep, setupView, type SetupChange, type SetupState, type SetupStepId, type SetupView } from './setupGuide'
import type { WorkspaceStore } from './store'
import type { WorkspaceActor } from './types'

type Tenant = {
  _id: string
  id: string
  setupGuide?: SetupState
  businessSettings?: { profile?: { values?: Record<string, string> } }
  bakerySpecialties?: { revision: number; preferences?: { categories?: string[]; items?: string[] } }
}

const INACTIVE: SetupState = { active: false, done: [], skipped: [] }

function clean(state: SetupState | undefined): SetupState {
  if (!state) return INACTIVE
  const ids = (list: unknown) => Array.isArray(list) ? list.filter(isSetupStep) : []
  return { active: state.active === true, done: ids(state.done), skipped: ids(state.skipped) }
}

export async function startSetup(db: Db, bakeryId: string) {
  await completeWrite(db.collection<Tenant>('bakeries').updateOne({ id: bakeryId }, { $set: { setupGuide: { active: true, done: ['profile'], skipped: [] } } }))
}

async function owner(store: WorkspaceStore, actor: WorkspaceActor | null) {
  if (!actor?.userId) throw new WorkspaceAuthError()
  const [member] = await store.findMembershipsByUser(actor.userId)
  if (!member || member.userId !== actor.userId || !roleAllows(member.role, 'update-bakery')) throw new WorkspaceForbiddenError()
  return member
}

async function read(db: Db, id: string) {
  const doc = await db.collection<Tenant>('bakeries').findOne({ id }, { projection: { setupGuide: 1, businessSettings: 1, bakerySpecialties: 1 } })
  if (!doc) throw new WorkspaceNotFoundError()
  return doc
}

async function view(db: Db, bakeryId: string, doc: Tenant): Promise<SetupView> {
  const detected: SetupStepId[] = ['profile']
  const values = doc.businessSettings?.profile?.values ?? {}
  if (values.phone || values.email || values.address || values.contact) detected.push('details')
  const topics = doc.bakerySpecialties?.preferences
  if (topics?.categories?.length || topics?.items?.length) detected.push('specialties')
  const [catalog, sales, connections] = await Promise.all([
    db.collection('catalog').findOne({ bakeryId }, { projection: { _id: 1 } }),
    db.collection('sales').findOne({ bakeryId }, { projection: { _id: 1 } }),
    bakeryConnections().then(all => all.store.list(bakeryId)).catch(() => []),
  ])
  if (catalog) detected.push('products')
  if (sales) detected.push('sales')
  if (connections.some(record => record.status !== 'pending')) detected.push('connections')
  return setupView(clean(doc.setupGuide), detected)
}

export async function loadSetup(store: WorkspaceStore, actor: WorkspaceActor | null): Promise<SetupView> {
  const { bakeryId } = await owner(store, actor)
  const db = await getMongoDb()
  return view(db, bakeryId, await read(db, bakeryId))
}

export async function updateSetup(store: WorkspaceStore, actor: WorkspaceActor | null, change: SetupChange): Promise<SetupView> {
  const { bakeryId } = await owner(store, actor)
  const db = await getMongoDb()
  const doc = await read(db, bakeryId)
  const setupGuide = changeSetup(clean(doc.setupGuide), change)
  await completeWrite(db.collection<Tenant>('bakeries').updateOne({ id: bakeryId }, { $set: { setupGuide } }))
  return view(db, bakeryId, { ...doc, setupGuide })
}

// Whether this person should finish setting up before the assistant opens.
export async function setupWaiting(store: WorkspaceStore, actor: WorkspaceActor): Promise<SetupView | null> {
  const [member] = await store.findMembershipsByUser(actor.userId)
  if (!member || !roleAllows(member.role, 'update-bakery')) return null
  const db = await getMongoDb()
  const doc = await read(db, member.bakeryId)
  if (!doc.setupGuide?.active) return null
  return view(db, member.bakeryId, doc)
}
