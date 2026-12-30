import { settingsStore } from '@/lib/business-settings/store'
import { emailOrderLink, orderLinkKeys } from '@/lib/payments/orderStatus'
import { counted } from '@/lib/siteEmail'
import { getMongoDb } from '@/lib/workspace/mongo'
import { orderEmailConfig } from './config'
import { ensureEmailIndexes, mongoEmailLog } from './mongo'
import { resendProvider } from './resend'
import type { OrderEmails } from './service'

let ready: Promise<unknown> | undefined

export async function orderEmails(): Promise<OrderEmails> {
  const db = await getMongoDb()
  const config = orderEmailConfig()
  if (config) {
    ready ??= ensureEmailIndexes(db).catch(error => {
      ready = undefined
      throw error
    })
    await ready
  }
  return {
    channel: config && { from: config.from, dailyLimit: config.dailyLimit, provider: counted(db, resendProvider(config.apiKey)) },
    log: mongoEmailLog(db),
    ...(config && { orderLink: emailOrderLink(orderLinkKeys()) }),
    // Without a readable contact email the preview says replies may not reach the bakery.
    contactEmail: bakeryId => settingsStore(db).read(bakeryId).then(saved => saved?.profile.values.email ?? null, () => null),
  }
}
