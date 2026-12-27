export const POINTS_OF_SALE = ['Toast', 'Square', 'Other', 'None'] as const
export type PointOfSale = (typeof POINTS_OF_SALE)[number]

export const RETENTION_MONTHS = 12
export const MAX_LOCATIONS = 500
export const MAX_HELP = 500

// A field people never see. Bots that fill in every field give themselves away.
export const TRAP_FIELD = 'leave_blank'

export interface EarlyAccessInput {
  name: string
  email: string
  bakeryName: string
  locations: number
  pointOfSale: PointOfSale
  help: string
  marketingOptIn: boolean
}

export interface EarlyAccessRequest extends EarlyAccessInput {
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
  // Resolves only once the request is stored. Someone already on the list keeps their first answers.
  save(input: EarlyAccessInput): Promise<void>
  list(): Promise<EarlyAccessRequest[]>
  remove(email: string): Promise<boolean>
  counts(): Promise<EarlyAccessCounts>
}
