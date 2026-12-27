import type { WebsitePageReader } from '@/lib/workspace/websiteImport'
import { countImport, type ImportLimits } from './importLimits'
import type { Network } from './publicFetch'
import { readWebsitePage } from './website'

/** The Bakery site import's way to read a page. It shares its limits with the business profile import. */
export function sitePageReader(limits: () => Promise<ImportLimits>, network: Network): WebsitePageReader {
  return async (address, { userId, bakeryId }) => {
    await countImport(await limits(), userId, bakeryId)
    const { url, html } = await readWebsitePage(network, address)
    return { html, sourceUrl: url.href }
  }
}
