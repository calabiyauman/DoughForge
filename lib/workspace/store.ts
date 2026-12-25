import type {
  Bakery,
  Campaign,
  Location,
  Membership,
  OnboardingInput,
} from '@/lib/workspace/types'

export interface WorkspaceStore {
  findMembershipsByUser(userId: string): Promise<Membership[]>
  findMembership(userId: string, bakeryId: string): Promise<Membership | null>
  getBakery(bakeryId: string): Promise<Bakery | null>
  listLocations(bakeryId: string): Promise<Location[]>
  listCampaigns(bakeryId: string): Promise<Campaign[]>
  getCampaign(campaignId: string): Promise<Campaign | null>
  createBakeryWithOwner(userId: string, input: OnboardingInput, now: string): Promise<{
    bakery: Bakery
    membership: Membership
    locations: Location[]
  }>
  updateBakery(bakeryId: string, input: OnboardingInput, now: string): Promise<{
    bakery: Bakery
    locations: Location[]
  }>
  createCampaign(bakeryId: string, userId: string, title: string, detail: string, now: string): Promise<Campaign>
  updateCampaign(campaignId: string, title: string, detail: string, now: string): Promise<Campaign>
  ensureIndexes(): Promise<void>
}
