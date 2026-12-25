export const MEMBERSHIP_ROLES = ['owner', 'manager', 'employee'] as const
export type MembershipRole = (typeof MEMBERSHIP_ROLES)[number]

export const BAKERY_TONES = ['Warm', 'Direct', 'Playful'] as const
export type BakeryTone = (typeof BAKERY_TONES)[number]

export const CAMPAIGN_STATUSES = ['draft'] as const
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number]

export const WEEKDAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const
export type Weekday = (typeof WEEKDAYS)[number]

export interface BakeryHours {
  day: Weekday
  closed: boolean
  open: string
  close: string
}

export interface BakeryBranding {
  primaryColor: string
}

export interface Bakery {
  id: string
  name: string
  timezone: string
  tone: BakeryTone
  branding: BakeryBranding
  hours: BakeryHours[]
  onboardingComplete: boolean
  createdAt: string
  updatedAt: string
}

export interface Membership {
  id: string
  bakeryId: string
  userId: string
  role: MembershipRole
  createdAt: string
}

export interface Location {
  id: string
  bakeryId: string
  name: string
  city: string
  region: string
  createdAt: string
  updatedAt: string
}

export interface Campaign {
  id: string
  bakeryId: string
  title: string
  detail: string
  status: CampaignStatus
  createdBy: string
  createdAt: string
  updatedAt: string
}

export interface WorkspaceActor {
  userId: string
  email: string
  name: string
}

export interface WorkspaceSnapshot {
  bakery: Bakery
  membership: Membership
  locations: Location[]
  campaigns: Campaign[]
}

export interface OnboardingInput {
  name: string
  timezone: string
  tone: BakeryTone
  branding: BakeryBranding
  hours: BakeryHours[]
  locations: Array<{ name: string; city: string; region: string }>
}

export interface CampaignDraftInput {
  title: string
  detail: string
}
