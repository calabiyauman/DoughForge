import { facebookFetch } from '@/lib/facebookLogin/fetch'
import { ensureFacebookLoginIndexes } from '@/lib/facebookLogin/grants'
import { ensureSocialIndexes, socialStore } from '@/lib/social/store'
import { isKillSwitchSurfaceDisabled } from '@/lib/workspace/killSwitch'
import { getMongoDb } from '@/lib/workspace/mongo'
import { facebookOAuth, instagramOAuth, metaConfig } from './meta'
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
  const facebook = metaConfig('facebook')
  const instagram = metaConfig('instagram')
  if ((config || facebook || instagram) && vault) {
    ready ??= Promise.all([ensureConnectionIndexes(db), ensureSocialIndexes(db), ensureFacebookLoginIndexes(db)]).catch(error => {
      ready = undefined
      throw error
    })
    await ready
  }
  return {
    store: connectionStore(db),
    vault,
    providers: {
      square: config && { ...squareOAuth(config), ...squareReads(config) },
      facebook: facebook && facebookOAuth(facebook, facebookFetch()),
      instagram: instagram && instagramOAuth(instagram),
    },
    paused: isKillSwitchSurfaceDisabled('connections'),
    social: socialStore(db),
  }
}
