import { DEMO_PRODUCTS } from '@/lib/sample/products'
import { defaultHours } from '@/lib/workspace/validation'
import { DEFAULT_STOREFRONT, completeCatalogInput, toPublicCatalogItem } from '@/lib/workspace/profile'
import type { CatalogItem, PublicStorefront } from '@/lib/workspace/types'

const SAMPLE_ITEMS: CatalogItem[] = [...DEMO_PRODUCTS].sort((a, b) => Number(b.category === 'Seasonal') - Number(a.category === 'Seasonal')).map(product => ({
  id: `demo-${product.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
  bakeryId: 'demo',
  ...completeCatalogInput({
    ...product,
    photoUrl: `/demo/${product.image}.jpg`,
    photoId: '',
    fulfillment: 'both',
    listedOnShop: true,
    ctaLabel: 'Add to request',
  }),
  createdAt: '',
  updatedAt: '',
}))

export const DEMO_SHOP_STOREFRONT: PublicStorefront = {
  bakery: {
    name: 'Sample Street Bakery',
    timezone: 'America/Chicago',
    branding: { primaryColor: '#344ddb' },
    hours: defaultHours(),
    locations: [
      { id: 'demo-main-street', name: 'Main Street', city: 'Exampleville', region: 'MN' },
      { id: 'demo-market-hall', name: 'Market Hall', city: 'Exampleville', region: 'MN' },
    ],
    storefront: {
      slug: 'demo',
      ...DEFAULT_STOREFRONT,
      headline: 'A little something worth sharing',
      intro: 'Fresh favorites for the week and made-to-order treats for your celebrations.',
      banner: 'Sample shop · Requests aren’t sent to a real bakery.',
      pickupNote: 'Pickup at Main Street or Market Hall.',
      deliveryNote: 'Local delivery by arrangement.',
      autoConfirmFixed: true,
      pickupWindows: {
        'demo-main-street': ['10 AM–11 AM', '11 AM–12 PM'],
        'demo-market-hall': ['10 AM–11 AM', '11 AM–12 PM'],
      },
    },
  },
  catalog: SAMPLE_ITEMS.map(toPublicCatalogItem),
}
