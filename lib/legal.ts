import type { Metadata } from 'next'
import { isEmailAddress } from '@/lib/orderEmail/config'
import { isCalendarDate } from '@/lib/workspace/calendarDate'

export interface LegalDetails {
  businessName: string
  contactEmail: string
  // The day the reviewed text takes effect, as YYYY-MM-DD.
  effectiveDate: string
}

// The one place to add these. /privacy and /terms are marked as drafts and hidden
// from search engines until all three are valid. Add the date only after the state approves
// the LLC under this exact name and a lawyer has reviewed the text.
export const LEGAL: LegalDetails = {
  businessName: 'DoughForge LLC',
  contactEmail: 'hello@doughforge.com',
  effectiveDate: '',
}

export function isLegalReady({ businessName, contactEmail, effectiveDate }: LegalDetails = LEGAL): boolean {
  return !!businessName.trim() && isEmailAddress(contactEmail) && isCalendarDate(effectiveDate)
}

export function legalMetadata(title: string, description: string, details: LegalDetails = LEGAL): Metadata {
  return {
    title: `${title} | DoughForge`,
    description,
    ...(!isLegalReady(details) && { robots: { index: false, follow: false } }),
  }
}
