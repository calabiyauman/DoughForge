import { isEmailAddress } from '@/lib/orderEmail/config'

export interface EarlyAccessContact {
  operatorName: string
  contactEmail: string
}

// The early access form needs both of these. Visitors see them next to the form.
// operatorName: the person or business collecting the requests.
// contactEmail: an inbox someone reads. People write to it to be removed from the list.
// Before setting EARLY_ACCESS_ENABLED=true: the state has approved the LLC under this exact
// name, and the inbox receives mail. This is separate from lib/legal.ts.
export const EARLY_ACCESS_CONTACT: EarlyAccessContact = {
  operatorName: 'DoughForge LLC',
  contactEmail: 'hello@doughforge.com',
}

export function isContactReady({ operatorName, contactEmail }: EarlyAccessContact): boolean {
  return !!operatorName.trim() && isEmailAddress(contactEmail)
}
