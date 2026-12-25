import { defaultHours } from '@/lib/workspace/validation'
import type { OnboardingInput } from '@/lib/workspace/types'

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
}
