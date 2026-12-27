import { bakeryFor } from './assistantFixture'
import { FakeMongo } from './FakeMongo'
import { FakeSquare } from './FakeSquare'
import {
  confirmConnection, finishConnection, startConnection, viewConnection, type Connections, type SignedIn,
} from '@/lib/connections/service'
import { connectionStore, ensureConnectionIndexes } from '@/lib/connections/store'
import type { ConnectionRecord } from '@/lib/connections/types'
import { tokenVault } from '@/lib/connections/vault'
import { MongoWorkspaceStore } from '@/lib/workspace/mongoStore'

export const KEY = `v1:${Buffer.alloc(32, 7).toString('base64')}`
export const DAY = 86_400_000

export async function connectionFixture() {
  const mongo = new FakeMongo()
  const workspace = new MongoWorkspaceStore(mongo.db)
  await workspace.ensureIndexes()
  await ensureConnectionIndexes(mongo.db)
  const square = new FakeSquare()
  const connections: Connections = {
    store: connectionStore(mongo.db), vault: tokenVault({ CONNECTIONS_ENCRYPTION_KEY: KEY }), providers: { square: square.service }, paused: false,
  }
  const records = () => mongo.collection('bakeryConnections').docs as unknown as ConnectionRecord[]

  async function open(userId = 'owner') {
    const base = await bakeryFor(workspace, userId)
    const signedIn: SignedIn = { actor: base.actor, sessionId: `session-${userId}` }
    const bakeryId = base.bakery.id
    const start = async () => new URL(await startConnection(workspace, connections, signedIn, 'square', { bakeryId, consent: true })).searchParams.get('state')!
    const finish = (state: string, merchantId = 'M-ONE', who = signedIn) =>
      finishConnection(workspace, connections, who, 'square', { state, code: square.allow(merchantId), error: '' })
    const view = () => viewConnection(workspace, connections, base.actor, 'square', bakeryId)
    const confirm = async () => confirmConnection(workspace, connections, base.actor, 'square', { bakeryId, connectionId: (await view()).pending!.connectionId })
    const connect = async (merchantId = 'M-ONE') => {
      const result = await finish(await start(), merchantId)
      if (result !== 'confirm') throw new Error(result)
      return confirm()
    }
    const live = () => connections.store.get(bakeryId, 'square', 'live')
    // Makes the saved record look older, in place.
    const age = (change: Partial<ConnectionRecord>) => Object.assign(records().find(row => row.bakeryId === bakeryId && row.status !== 'pending')!, change)
    return { ...base, signedIn, bakeryId, start, finish, view, confirm, connect, live, age }
  }

  return { mongo, workspace, square, connections, records, open }
}
