import { defaultHours } from '@/lib/workspace/validation'
import type { OnboardingInput } from '@/lib/workspace/types'

// What "Fill in a sample bakery" uses during setup. The same made-up bakery as /demo and /shop.
export const SAMPLE_ONBOARDING: OnboardingInput = {
  name: 'Sample Street Bakery',
  timezone: 'America/Chicago',
  tone: 'Warm',
  branding: { primaryColor: '#354edb' },
  hours: defaultHours(),
  locations: [
    { name: 'Main Street', city: 'Exampleville', region: 'MN' },
    { name: 'Market Hall', city: 'Exampleville', region: 'MN' },
  ],
  goals: { weeklyOrders: 60, weeklyRevenueCents: 180000 },
  voiceSample: 'Warm neighborhood bakery voice. Mention pickup towns and keep prices clear.',
  defaultLeadTimeHours: 24,
}
