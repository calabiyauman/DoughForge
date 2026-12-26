import { defaultHours } from '@/lib/workspace/validation'
import type { CatalogItemInput, OnboardingInput } from '@/lib/workspace/types'

/** Test and onboarding suggestion only. This does not load or change Kay & Rose production data. */
export const KAY_AND_ROSE_PILOT_FIXTURE: OnboardingInput = {
  name: 'Kay & Rose',
  timezone: 'America/New_York',
  tone: 'Warm',
  branding: { primaryColor: '#354edb' },
  hours: defaultHours(),
  locations: [
    { name: 'Johnsonburg', city: 'Johnsonburg', region: 'PA' },
    { name: 'Kane', city: 'Kane', region: 'PA' },
  ],
  goals: { weeklyOrders: 60, weeklyRevenueCents: 180000 },
  voiceSample: 'Warm neighborhood bakery voice. Mention pickup towns and keep prices clear.',
  defaultLeadTimeHours: 24,
}

/** Sample catalog only. These items are not live Kay & Rose products or prices. */
export const KAY_AND_ROSE_SAMPLE_CATALOG: CatalogItemInput[] = [
  { name: 'Cinnamon rolls', priceCents: 400, photoUrl: '', photoId: '', dailyCapacity: 24, leadTimeHours: 18, description: 'Sample weekend rolls.', category: 'Bakery', occasion: 'weekend', listedOnShop: true, ctaLabel: 'Add to request' },
  { name: 'Cookie box', priceCents: 1800, photoUrl: '', photoId: '', dailyCapacity: 10, leadTimeHours: 24, description: 'Sample cookie box.', category: 'Cookies', occasion: 'gifting', listedOnShop: true, ctaLabel: 'Build a cookie tray' },
  { name: 'Sourdough loaf', priceCents: 800, photoUrl: '', photoId: '', dailyCapacity: 12, leadTimeHours: 36, description: 'Sample loaf.', category: 'Bread', occasion: '', listedOnShop: true, ctaLabel: 'Add to request' },
]
