import { FirstPartyAnalyticsBeacon } from '@/components/analytics/FirstPartyAnalyticsBeacon'
import { ShopClient } from '@/components/shop/ShopClient'
import { DEMO_SHOP_STOREFRONT } from '@/lib/workspace/demoShop'
import { shopMetadata, shopOrigin } from '@/lib/workspace/shopMetadata'

export function generateMetadata({ searchParams }: { searchParams: { product?: string } }) {
  return shopMetadata(DEMO_SHOP_STOREFRONT, undefined, searchParams.product, shopOrigin(process.env.BETTER_AUTH_URL))
}

export default function DemoShopPage() {
  return (
    <>
      <FirstPartyAnalyticsBeacon path="/shop" surface="shop" />
      <ShopClient storefront={DEMO_SHOP_STOREFRONT} demo />
    </>
  )
}
