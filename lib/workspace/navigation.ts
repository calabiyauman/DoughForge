import type { Area } from './areas'
import { roleAllows, type WorkspaceAction } from './authorization'
import type { MembershipRole } from './types'

export type NavPage = { label: string; href: string }
export type NavGroup = {
  id: 'home' | 'orders' | 'kitchen' | 'products' | 'marketing' | 'sales' | 'settings'
  label: string
  // Home and Settings belong to no single area, so they stay neutral.
  area: Area | null
  pages: NavPage[]
}

type Page = NavPage & { needs?: WorkspaceAction }

const GROUPS: Array<Omit<NavGroup, 'pages'> & { pages: Page[] }> = [
  { id: 'home', label: 'Home', area: null, pages: [{ label: 'Home', href: '/workspace' }] },
  {
    id: 'orders', label: 'Orders', area: 'orders', pages: [
      { label: 'Requests and pickups', href: '/workspace/shop' },
      { label: 'Inbox', href: '/workspace/inbox', needs: 'manage-connections' },
      { label: 'Invoices and deposits', href: '/workspace/shop/invoices' },
      { label: 'Shop settings', href: '/workspace/shop/settings' },
    ],
  },
  {
    id: 'kitchen', label: 'Kitchen', area: 'kitchen', pages: [
      { label: 'What to make', href: '/workspace/kitchen' },
      { label: 'Ingredients', href: '/workspace/kitchen/ingredients' },
      { label: 'Recipes', href: '/workspace/kitchen/recipes' },
      { label: 'Recipe Lab', href: '/workspace/kitchen/recipe-lab' },
      { label: 'Stock history', href: '/workspace/kitchen/history' },
    ],
  },
  { id: 'products', label: 'Products', area: 'products', pages: [
    { label: 'Products', href: '/workspace/products' },
    { label: 'Cookie cutter', href: '/workspace/products/cutter' },
  ] },
  {
    id: 'marketing', label: 'Marketing', area: 'marketing', pages: [
      { label: 'Campaigns', href: '/workspace/campaigns' },
      { label: 'Facebook posts', href: '/workspace/facebook', needs: 'manage-connections' },
      { label: 'Calendar', href: '/workspace/calendar' },
      { label: 'Photos', href: '/workspace/photos' },
      { label: 'Trends and events', href: '/workspace/trends' },
      { label: 'Bakery site', href: '/workspace/site' },
    ],
  },
  {
    id: 'sales', label: 'Sales and reports', area: 'sales', pages: [
      { label: 'Reports', href: '/workspace/sales' },
      { label: 'Import sales', href: '/workspace/sales/import' },
    ],
  },
  {
    id: 'settings', label: 'Settings', area: null, pages: [
      { label: 'Bakery profile', href: '/workspace/onboarding', needs: 'update-bakery' },
      { label: 'Business details', href: '/workspace/settings', needs: 'update-bakery' },
      { label: 'Connected Accounts', href: '/workspace/connections', needs: 'read-connections' },
      { label: 'Bakery notes', href: '/workspace/context', needs: 'read-ai-context' },
      { label: 'Ads tracking', href: '/workspace/settings/ads', needs: 'read-ads' },
      { label: 'Plan and credits', href: '/workspace/settings/billing', needs: 'read-billing' },
      { label: 'Support', href: '/workspace/support', needs: 'read-support' },
      { label: 'Backup and deletion', href: '/workspace/settings/backup', needs: 'export-bakery' },
    ],
  },
]

// This decides what the menu shows, not who may open a page. Each page checks that itself.
export function workspaceNavigation(role: MembershipRole): NavGroup[] {
  return GROUPS.map(({ pages, ...group }) => ({
    ...group,
    pages: pages.filter(({ needs }) => !needs || roleAllows(role, needs)).map(({ label, href }) => ({ label, href })),
  })).filter(({ pages }) => pages.length > 0)
}

export function currentGroup(groups: NavGroup[], pathname: string): NavGroup | undefined {
  return groups.find(({ pages }) => pages.some(({ href }) => href === pathname))
}

// Sections that were part of the old one-page overview. Browsers don't send the part after
// "#" to the server, so the home page forwards these.
const OLD_SECTIONS = new Map([
  ['#catalog', '/workspace/products'],
  ['#campaigns', '/workspace/campaigns'],
  ['#saved-drafts', '/workspace/campaigns#saved-drafts'],
  ['#manual-draft', '/workspace/campaigns#manual-draft'],
  ['#requests', '/workspace/shop#requests'],
  ['#sales-import', '/workspace/sales/import'],
])

export function movedSection(hash: string): string | null {
  return OLD_SECTIONS.get(hash) ?? null
}
