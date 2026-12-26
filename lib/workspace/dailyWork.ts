import { roleAllows } from './authorization'
import type { CampaignStatus, MembershipRole, RequestStatus } from './types'

interface DailyWork {
  role: MembershipRole
  products: number
  campaigns: readonly { status: CampaignStatus }[]
  requests: readonly { status: RequestStatus; preferredDate: string }[]
  today: string
}

export function nextBakeryTask({role, products, campaigns, requests, today}: DailyWork) {
  const due = requests.filter(r => (r.status === 'confirmed' || r.status === 'ready') && r.preferredDate <= today).length
  const waiting = requests.filter(r => r.status === 'requested').length
  const drafts = campaigns.filter(c => c.status === 'draft').length
  if (due) return {
    title: due === 1 ? 'One order is due today or overdue' : `${due} orders are due today or overdue`,
    note: 'Check the location and fulfillment date before handing off each order.',
    label: 'View orders', href: '/workspace/shop#requests',
  }
  if (waiting) return {
    title: waiting === 1 ? 'One request needs review' : `${waiting} requests need review`,
    note: 'Check capacity and pickup details before promising a spot.',
    label: roleAllows(role, 'write-requests') ? 'Review requests' : 'View requests', href: '/workspace/shop#requests',
  }
  if (drafts && roleAllows(role, 'approve-campaigns')) return {
    title: drafts === 1 ? 'One draft is ready for review' : `${drafts} drafts are ready for review`,
    note: 'Check the price, photo and pickup details. Approval keeps the draft here without publishing it.',
    label: 'Review drafts', href: '#saved-drafts',
  }
  if (!products) return roleAllows(role, 'write-catalog') ? {
    title: 'Start with one special',
    note: 'Add its price, a photo and how many you can make at each location.',
    label: 'Add a product', href: '#catalog',
  } : {
    title: 'Plan your first special', note: 'Write a draft while your manager sets up the catalog.',
    label: 'Write a draft', href: '#manual-draft',
  }
  return {
    title: 'What’s coming out of the oven?',
    note: 'Choose a product and add a detail from the kitchen for your social posts and email.',
    label: 'Plan a campaign', href: '#campaigns',
  }
}
