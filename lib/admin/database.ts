import type { Db } from 'mongodb'
import { ensureDemoIndexes } from '@/lib/demoBooking/store'
import { getMongoDb } from '@/lib/workspace/mongo'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'

// No admin query may hold up the database for longer than this.
export const QUERY_MS = 8_000

let ready: Promise<unknown> | undefined

export async function adminDb(): Promise<Db> {
  // Creates the workspace's own indexes, which the counts here use too.
  await getMongoWorkspaceStore()
  const db = await getMongoDb()
  ready ??= ensureAdminIndexes(db).catch(error => {
    ready = undefined
    throw error
  })
  await ready
  return db
}

export async function ensureAdminIndexes(db: Db) {
  // Better Auth already indexes sessions by person.
  const expires = { expireAfterSeconds: 0 }
  await Promise.all([
    db.collection('earlyAccessRollout').createIndex({ expiresAt: 1 }, expires),
    db.collection('invitedPeople').createIndex({ expiresAt: 1 }, expires),
    db.collection('signupInvites').createIndex({ deleteAt: 1 }, expires),
    db.collection('signupInvites').createIndex({ requestKey: 1 }),
    db.collection('adminLimits').createIndex({ expiresAt: 1 }, expires),
    db.collection('adminAudit').createIndex({ expiresAt: 1 }, expires),
    db.collection('adminAudit').createIndex({ phase: 1, at: -1 }),
    db.collection('adminAudit').createIndex({ actionId: 1 }),
    db.collection('bakeryNotes').createIndex({ bakeryId: 1, createdAt: -1 }),
    db.collection('bakeries').createIndex({ createdAt: -1 }),
    db.collection('assistantUsage').createIndex({ day: 1 }),
    db.collection('user').createIndex({ createdAt: -1 }),
    db.collection('session').createIndex({ updatedAt: -1 }),
    ensureDemoIndexes(db),
  ])
}
