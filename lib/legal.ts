import type { Metadata } from 'next'
import { isEmailAddress } from '@/lib/orderEmail/config'
import { isCalendarDate } from '@/lib/workspace/calendarDate'

export interface LegalDetails {
  businessName: string
  // True only once the state has approved the company under this exact name.
  businessNameApproved: boolean
  contactEmail: string
  // The day the reviewed text takes effect, as YYYY-MM-DD.
  effectiveDate: string
  // True only once a lawyer has reviewed both pages.
  reviewed: boolean
}

// The one place to change these. /privacy and /terms stay hidden from search
// engines until nothing is missing.
export const LEGAL: LegalDetails = {
  businessName: 'Carbon City',
  businessNameApproved: false,
  contactEmail: 'hello@doughforge.com',
  effectiveDate: '',
  reviewed: false,
}

export const PRIVACY_UPDATED = 'December 29, 2026'

export function missingLegalDetails({ businessName, businessNameApproved, contactEmail, effectiveDate, reviewed }: LegalDetails = LEGAL): string[] {
  return [
    ...(businessName.trim() && businessNameApproved ? [] : ['a confirmed business name']),
    ...(isEmailAddress(contactEmail) ? [] : ['a contact email']),
    ...(isCalendarDate(effectiveDate) ? [] : ['an effective date']),
    ...(reviewed ? [] : ['a lawyer’s review']),
  ]
}

// The address to show, or null when it isn't one people could write to.
export function legalEmail({ contactEmail }: LegalDetails = LEGAL): string | null {
  return isEmailAddress(contactEmail) ? contactEmail : null
}

export function isLegalReady(details: LegalDetails = LEGAL): boolean {
  return missingLegalDetails(details).length === 0
}

export function legalMetadata(title: string, description: string, details: LegalDetails = LEGAL): Metadata {
  return {
    title: `${title} | DoughForge`,
    description,
    ...(!isLegalReady(details) && { robots: { index: false, follow: false } }),
  }
}
