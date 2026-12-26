import { notFound } from 'next/navigation'
import { AppChrome } from '@/components/brand/AppChrome'
import { SiteClient } from '@/components/site/SiteClient'
import { siteStyles } from '@/components/site/site.css'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { getPublicBakerySite } from '@/lib/workspace/service'
import { parseStorefrontSlug } from '@/lib/workspace/validation'
import { WorkspaceError } from '@/lib/workspace/errors'

export const dynamic = 'force-dynamic'
export const metadata = {
  title: 'Bakery site | DoughForge',
  description: 'Branded bakery site for hours, locations, and specials. No payment is taken on this page.',
}

export default async function BakerySitePage({ params }: { params: { slug: string } }) {
  if (!isWorkspaceConfigured()) {
    return (
      <AppChrome className="site" styles={siteStyles} footerNote="Live bakery sites stay closed until workspace storage is configured.">
        <main>
          <h1>Site unavailable</h1>
          <p>Live bakery sites fail closed until MONGODB_URI, MONGODB_DB, and BETTER_AUTH_SECRET are set.</p>
          <p><a href="/site">Open the sample site</a></p>
        </main>
      </AppChrome>
    )
  }

  try {
    const slug = parseStorefrontSlug(params.slug)
    const store = await getMongoWorkspaceStore()
    const site = await getPublicBakerySite(store, slug)
    return <SiteClient site={site} slug={slug} />
  } catch (error) {
    if (error instanceof WorkspaceError && error.status === 404) notFound()
    throw error
  }
}
