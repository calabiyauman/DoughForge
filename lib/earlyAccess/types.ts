import type { ConsentVersion } from './consent'

// Long enough to reach people before launch and for a good while after it.
export const RETENTION_MONTHS = 24

// A field people never see. Bots that fill in every field give themselves away.
export const TRAP_FIELD = 'leave_blank'

export interface EarlyAccessInput {
  email: string
  // Both are optional, so either can be empty.
  name: string
  bakeryName: string
  // The marketing wording this person agreed to, or null if they didn't.
  agreedTo: ConsentVersion | null
}

export interface MarketingConsent {
  version: ConsentVersion
  at: Date
}

export type EarlyAccessRequest = Omit<EarlyAccessInput, 'agreedTo'> & {
  consent: MarketingConsent | null
  // Wins over consent, and stays after the request is deleted.
  unsubscribedAt: Date | null
  createdAt: Date
  expiresAt: Date
}

export interface EarlyAccessCounts {
  landingViews: number
  demoViews: number
  requests: number
}

export type TurnResult = 'ok' | 'visitor-limit' | 'daily-limit'

export interface EarlyAccessStore {
  // Counts one attempt before anything is saved.
  takeTurn(visitor: string): Promise<TurnResult>
  // Resolves only once the request is stored. Someone already on the list keeps their first
  // answers, but can still agree to marketing.
  save(input: EarlyAccessInput): Promise<void>
  list(): Promise<EarlyAccessRequest[]>
  remove(email: string): Promise<boolean>
  // Takes the scrambled form of an email, so it also works for people who aren't on the list.
  unsubscribe(key: string): Promise<void>
  counts(): Promise<EarlyAccessCounts>
}

export function mayReceiveMarketing({ consent, unsubscribedAt }: Pick<EarlyAccessRequest, 'consent' | 'unsubscribedAt'>): boolean {
  return consent !== null && unsubscribedAt === null
}
