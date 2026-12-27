import { isKillSwitchSurfaceDisabled } from '@/lib/workspace/killSwitch'
import { getMongoDb } from '@/lib/workspace/mongo'
import type { Connections } from './service'
import { squareConfig, squareOAuth } from './square'
import { squareReads } from './squareReads'
import { connectionStore, ensureConnectionIndexes } from './store'
import { tokenVault } from './vault'

let ready: Promise<unknown> | undefined

export async function bakeryConnections(): Promise<Connections> {
  const db = await getMongoDb()
  const config = squareConfig()
  const vault = tokenVault()
  if (config && vault) {
    ready ??= ensureConnectionIndexes(db).catch(error => {
      ready = undefined
      throw error
    })
    await ready
  }
  return {
    store: connectionStore(db),
    vault,
    providers: { square: config && { ...squareOAuth(config), ...squareReads(config) } },
    paused: isKillSwitchSurfaceDisabled('connections'),
  }
}
