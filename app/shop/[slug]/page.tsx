import { notFound } from 'next/navigation'
import { BakeryAdsTags } from '@/components/analytics/BakeryAdsTags'
import { FirstPartyAnalyticsBeacon } from '@/components/analytics/FirstPartyAnalyticsBeacon'
import { AppChrome } from '@/components/brand/AppChrome'
import { PublicClosedLink } from '@/components/brand/PublicClosedLink'
import { ShopClient } from '@/components/shop/ShopClient'
import { shopStyles } from '@/components/shop/shop.css'
import { bakeryConnections } from '@/lib/connections/server'
import { publicChatLinks } from '@/lib/social/chat'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { getPublicBakeryAdsTags, getPublicStorefront } from '@/lib/workspace/service'
import { parseStorefrontSlug } from '@/lib/workspace/validation'
import { shopMetadata, shopOrigin } from '@/lib/workspace/shopMetadata'
import { WorkspaceError, WorkspaceExpiredError, WorkspaceKillSwitchError } from '@/lib/workspace/errors'

export const dynamic = 'force-dynamic'
export async function generateMetadata({ params, searchParams }: { params: { slug: string }; searchParams: { product?: string } }) {
  try {
    if (isWorkspaceConfigured()) {
      const slug = parseStorefrontSlug(params.slug)
      const storefront = await getPublicStorefront(await getMongoWorkspaceStore(), slug)
      return shopMetadata(storefront, slug, searchParams.product, shopOrigin(process.env.BETTER_AUTH_URL))
    }
  } catch { /* An unavailable shop must not leak its details in metadata. */ }
  return { title: 'Bakery shop | DoughForge', description: 'Bakery shop.' }
}

export default async function BakeryShopPage({ params }: { params: { slug: string } }) {
  if (!isWorkspaceConfigured()) {
    return (
      <AppChrome className="shop" styles={shopStyles}>
        <main id="main-content">
          <h1>Shop unavailable</h1>
          <p>This shop isn’t available right now. Please try again later.</p>
          <p><a href="/shop">Open the sample shop</a></p>
        </main>
      </AppChrome>
    )
  }

  try {
    const slug = parseStorefrontSlug(params.slug)
    const store = await getMongoWorkspaceStore()
    const storefront = await getPublicStorefront(store, slug)
    const [adsTags, chat] = await Promise.all([
      getPublicBakeryAdsTags(store, slug, 'shop'),
      publicChatLinks(store, bakeryConnections, slug, 'shop'),
    ])
    return (
      <>
        <FirstPartyAnalyticsBeacon path={`/shop/${slug}`} surface="shop" slug={slug} />
        <BakeryAdsTags slug={slug} tags={adsTags} />
        <ShopClient storefront={storefront} slug={slug} chat={chat} adsTags={adsTags} />
      </>
    )
  } catch (error) {
    if (error instanceof WorkspaceKillSwitchError) {
      return (
        <AppChrome className="shop" styles={shopStyles}>
          <main id="main-content">
            <h1>Shop unavailable</h1>
            <p>{error.message}</p>
            <p><a href="/shop">Open the sample shop</a></p>
          </main>
        </AppChrome>
      )
    }
    if (error instanceof WorkspaceExpiredError) {
      return <PublicClosedLink surface="shop" message={error.message} className="shop" styles={shopStyles} />
    }
    if (error instanceof WorkspaceError && error.status === 404) notFound()
    throw error
  }
}
