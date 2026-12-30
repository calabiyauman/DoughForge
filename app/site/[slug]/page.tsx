import { notFound } from 'next/navigation'
import { BakeryAdsTags } from '@/components/analytics/BakeryAdsTags'
import { FirstPartyAnalyticsBeacon } from '@/components/analytics/FirstPartyAnalyticsBeacon'
import { AppChrome } from '@/components/brand/AppChrome'
import { PublicClosedLink } from '@/components/brand/PublicClosedLink'
import { SiteClient } from '@/components/site/SiteClient'
import { siteStyles } from '@/components/site/site.css'
import { bakeryConnections } from '@/lib/connections/server'
import { publicChatLinks } from '@/lib/social/chat'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { getPublicBakeryAdsTags, getPublicBakerySite } from '@/lib/workspace/service'
import { parseStorefrontSlug } from '@/lib/workspace/validation'
import { WorkspaceError, WorkspaceExpiredError, WorkspaceKillSwitchError } from '@/lib/workspace/errors'

export const dynamic = 'force-dynamic'
export const metadata = {
  title: 'Bakery site | DoughForge',
  description: 'Bakery hours, locations and specials.',
}

export default async function BakerySitePage({ params }: { params: { slug: string } }) {
  if (!isWorkspaceConfigured()) {
    return (
      <AppChrome className="site" styles={siteStyles}>
        <main id="main-content">
          <h1>Site unavailable</h1>
          <p>This site isn’t available right now. Please try again later.</p>
          <p><a href="/site">Open the sample site</a></p>
        </main>
      </AppChrome>
    )
  }

  try {
    const slug = parseStorefrontSlug(params.slug)
    const store = await getMongoWorkspaceStore()
    const site = await getPublicBakerySite(store, slug)
    const [adsTags, chat] = await Promise.all([
      getPublicBakeryAdsTags(store, slug, 'site'),
      publicChatLinks(store, bakeryConnections, slug, 'site'),
    ])
    return (
      <>
        <FirstPartyAnalyticsBeacon path={`/site/${slug}`} surface="site" slug={slug} />
        <BakeryAdsTags slug={slug} tags={adsTags} />
        <SiteClient site={site} slug={slug} chat={chat} />
      </>
    )
  } catch (error) {
    if (error instanceof WorkspaceKillSwitchError) {
      return (
        <AppChrome className="site" styles={siteStyles}>
          <main id="main-content">
            <h1>Site unavailable</h1>
            <p>{error.message}</p>
            <p><a href="/site">Open the sample site</a></p>
          </main>
        </AppChrome>
      )
    }
    if (error instanceof WorkspaceExpiredError) {
      return <PublicClosedLink surface="site" message={error.message} className="site" styles={siteStyles} />
    }
    if (error instanceof WorkspaceError && error.status === 404) notFound()
    throw error
  }
}
