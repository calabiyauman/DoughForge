import { ShopClient } from '@/components/shop/ShopClient'
import { DEMO_SHOP_STOREFRONT } from '@/lib/workspace/demoShop'

export const metadata = {
  title: 'Shop | DoughForge',
  description: 'Sample bakery request shop. Customers send a request; the bakery confirms availability and pricing.',
}

export default function DemoShopPage() {
  return <ShopClient storefront={DEMO_SHOP_STOREFRONT} demo />
}
