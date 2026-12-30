import type { ConsentVersion } from './consent'
import type { UtmTags } from './utm'

// The same words for a new email and one already on the list, so nobody can check who signed up.
export const SAVED_MESSAGE = "You're on the list. We'll email you when your spot opens."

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
  // Campaign tags from the link this person arrived by. Left out when there were none.
  utm?: UtmTags
}

export interface MarketingConsent {
  version: ConsentVersion
  at: Date
}

// "failed" means it definitely wasn't sent. "unknown" also covers one that's being sent now.
export type WelcomeState = 'sent' | 'failed' | 'unknown'
export interface Welcome {
  // Different for each email, so a repeat of one request to the provider can't send two.
  id: string
  state: WelcomeState
  at: Date
}

export type EarlyAccessRequest = Omit<EarlyAccessInput, 'agreedTo'> & {
  consent: MarketingConsent | null
  // The latest confirmation email, or null if none has been tried.
  welcome: Welcome | null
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
  // Someone on the list, by the scrambled form of their email. Only works for people who have
  // been sent a confirmation email.
  find(person: string): Promise<Pick<EarlyAccessRequest, 'email' | 'name' | 'bakeryName'> | null>
  // Claims the next confirmation email for this person, so only one server sends it. Null if they
  // have had one or a limit was reached. The owner passes null, which skips both checks.
  startWelcome(email: string, from: { visitor: string; address: string } | null): Promise<Welcome | null>
  finishWelcome(email: string, welcome: Welcome): Promise<void>
  list(): Promise<EarlyAccessRequest[]>
  remove(email: string): Promise<boolean>
  // Takes the scrambled form of an email, so it also works for people who aren't on the list.
  unsubscribe(key: string): Promise<void>
  counts(): Promise<EarlyAccessCounts>
}

export function mayReceiveMarketing({ consent, unsubscribedAt }: Pick<EarlyAccessRequest, 'consent' | 'unsubscribedAt'>): boolean {
  return consent !== null && unsubscribedAt === null
}
