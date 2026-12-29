import { defaultHours } from '@/lib/workspace/validation'
import type { CatalogItemInput, OnboardingInput } from '@/lib/workspace/types'

/** Test data only. A made-up bakery, with no live bakery records. */
export const SAMPLE_PILOT_FIXTURE: OnboardingInput = {
  name: 'Harbor Loaf Bakery',
  timezone: 'America/New_York',
  tone: 'Warm',
  branding: { primaryColor: '#354edb' },
  hours: defaultHours(),
  locations: [
    { name: 'River Street', city: 'Millford', region: 'MN' },
    { name: 'Station Hall', city: 'Lakeside', region: 'MN' },
  ],
  goals: { weeklyOrders: 60, weeklyRevenueCents: 180000 },
  voiceSample: 'Warm neighborhood bakery voice. Mention pickup towns and keep prices clear.',
  defaultLeadTimeHours: 24,
}

/** Sample catalog only. These items are not a live bakery’s products or prices. */
export const SAMPLE_PILOT_CATALOG: CatalogItemInput[] = [
  { name: 'Cinnamon rolls', priceCents: 400, photoUrl: '', photoId: '', dailyCapacity: 24, leadTimeHours: 18, description: 'Sample weekend rolls.', category: 'Bakery', occasion: 'weekend', listedOnShop: true, ctaLabel: 'Add to request' },
  { name: 'Cookie box', priceCents: 1800, photoUrl: '', photoId: '', dailyCapacity: 10, leadTimeHours: 24, description: 'Sample cookie box.', category: 'Cookies', occasion: 'gifting', listedOnShop: true, ctaLabel: 'Add to request' },
  { name: 'Sourdough loaf', priceCents: 800, photoUrl: '', photoId: '', dailyCapacity: 12, leadTimeHours: 36, description: 'Sample loaf.', category: 'Bread', occasion: '', listedOnShop: true, ctaLabel: 'Add to request' },
]
