import { getMongoDb } from '@/lib/workspace/mongo'
import type { WebsitePageReader } from '@/lib/workspace/websiteImport'
import { ensureImportLimitIndexes, mongoImportLimits, type ImportLimits } from './importLimits'
import { publicNetwork } from './publicFetch'
import { sitePageReader } from './sitePage'

let ready: Promise<unknown> | undefined

export async function importLimits(): Promise<ImportLimits> {
  const db = await getMongoDb()
  ready ??= ensureImportLimitIndexes(db).catch(error => {
    ready = undefined
    throw error
  })
  await ready
  return mongoImportLimits(db)
}

export const readSitePage: WebsitePageReader = sitePageReader(importLimits, publicNetwork)
