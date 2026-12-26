import { FirstPartyAnalyticsBeacon } from '@/components/analytics/FirstPartyAnalyticsBeacon'
import { SiteClient } from '@/components/site/SiteClient'
import { DEMO_SHOP_STOREFRONT } from '@/lib/workspace/demoShop'

export const metadata = {
  title: 'Bakery site | DoughForge',
  description: 'Sample branded bakery site with hours, locations, and specials. No payment is taken.',
}

export default function DemoSitePage() {
  return (
    <>
      <FirstPartyAnalyticsBeacon path="/site" surface="site" />
      <SiteClient
        demo
        site={{
          bakery: DEMO_SHOP_STOREFRONT.bakery,
          catalog: DEMO_SHOP_STOREFRONT.catalog,
          shopOpen: true,
        }}
      />
    </>
  )
}
