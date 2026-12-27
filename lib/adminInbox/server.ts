import { getMongoDb } from '@/lib/workspace/mongo'
import { getWorkspaceActor } from '@/lib/workspace/session'
import { inboxHandlers } from './handlers'
import { ensureInboxIndexes, mongoInboxSends, type InboxSends } from './sends'

let ready: Promise<unknown> | undefined

async function inboxSends(): Promise<InboxSends> {
  const db = await getMongoDb()
  ready ??= ensureInboxIndexes(db).catch((error) => {
    ready = undefined
    throw error
  })
  await ready
  return mongoInboxSends(db)
}

export const adminInbox = inboxHandlers({ env: process.env, actor: getWorkspaceActor, sends: inboxSends })
