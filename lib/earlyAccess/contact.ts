import { isEmailAddress } from '@/lib/orderEmail/config'

export interface EarlyAccessContact {
  operatorName: string
  contactEmail: string
}

// The one place to change who runs the early access form and demo bookings.
// operatorName: visitors see it next to the form. Use the trading name, not a company name,
// until the company legally exists. This is separate from lib/legal.ts.
// contactEmail: an inbox someone reads. Removal requests, replies and booking notices go here.
export const EARLY_ACCESS_CONTACT: EarlyAccessContact = {
  operatorName: 'DoughForge',
  contactEmail: 'hello@doughforge.com',
}

export function isContactReady({ operatorName, contactEmail }: EarlyAccessContact): boolean {
  return !!operatorName.trim() && isEmailAddress(contactEmail)
}
