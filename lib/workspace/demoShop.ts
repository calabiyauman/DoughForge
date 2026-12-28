import { defaultHours } from '@/lib/workspace/validation'
import { DEFAULT_STOREFRONT, completeCatalogInput, noticeFromLeadTime, toPublicCatalogItem } from '@/lib/workspace/profile'
import type { CatalogItem, PublicStorefront } from '@/lib/workspace/types'

const SAMPLE_ITEMS: CatalogItem[] = [
  {
    id: 'demo-cake',
    bakeryId: 'demo',
    ...completeCatalogInput({
      name: 'Celebration cake',
      priceCents: 4500,
      photoUrl: 'https://www.kayandrose.com/featured/strawberry-bow-cakes.jpg',
      photoId: '',
      dailyCapacity: 4,
      leadTimeHours: 72,
      description: 'Sample celebration cake for the public demo shop. This is not a live bakery listing.',
      category: 'Signature',
      occasion: 'birthday',
      priceNote: 'Starting price is a sample estimate.',
      noticeLabel: noticeFromLeadTime(72),
      fulfillment: 'both',
      listedOnShop: true,
      ctaLabel: 'Add to request',
    }),
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'demo-cupcakes',
    bakeryId: 'demo',
    ...completeCatalogInput({
      name: 'Cupcake box',
      priceCents: 3000,
      photoUrl: 'https://www.kayandrose.com/Cakes/cupcakeBox.jpg',
      photoId: '',
      dailyCapacity: 8,
      leadTimeHours: 24,
      description: 'Sample cupcake box with flavor notes left for the bakery to confirm.',
      category: 'Cupcakes',
      occasion: 'gifting',
      priceNote: 'Starting price includes a sample half-dozen.',
      noticeLabel: noticeFromLeadTime(24),
      fulfillment: 'both',
      listedOnShop: true,
      ctaLabel: 'Add to request',
    }),
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'demo-cookies',
    bakeryId: 'demo',
    ...completeCatalogInput({
      name: 'Cookie gifting tray',
      priceCents: 4000,
      photoUrl: 'https://www.kayandrose.com/featured/bakery-gifting-cookie-tray.jpg',
      photoId: '',
      dailyCapacity: 6,
      leadTimeHours: 72,
      description: 'Sample cookie tray. Customers send a request; the bakery confirms the order.',
      category: 'Cookies',
      occasion: 'gifting',
      priceNote: 'Starting price includes one dozen sample cookies.',
      noticeLabel: noticeFromLeadTime(72),
      fulfillment: 'both',
      listedOnShop: true,
      ctaLabel: 'Add to request',
    }),
    createdAt: '',
    updatedAt: '',
  },
]

export const DEMO_SHOP_STOREFRONT: PublicStorefront = {
  bakery: {
    // The same made-up bakery as /demo.
    name: 'Sample Street Bakery',
    timezone: 'America/Chicago',
    branding: { primaryColor: '#8a4b3a' },
    hours: defaultHours(),
    locations: [
      { id: 'demo-main-street', name: 'Main Street', city: 'Exampleville', region: 'MN' },
      { id: 'demo-market-hall', name: 'Market Hall', city: 'Exampleville', region: 'MN' },
    ],
    storefront: {
      slug: 'demo',
      ...DEFAULT_STOREFRONT,
      intro: 'Choose a treat, then tell us how you’d like it. This sends a request, not a payment.',
      banner: 'Sample shop · Requests aren’t sent to a real bakery.',
      pickupNote: 'Pickup at Main Street or Market Hall.',
      deliveryNote: 'Local delivery by arrangement.',
    },
  },
  catalog: SAMPLE_ITEMS.map(toPublicCatalogItem),
}
