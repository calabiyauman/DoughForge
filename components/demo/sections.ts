import type { Area } from '@/lib/workspace/areas'
import type { NavGroup } from '@/lib/workspace/navigation'

export const SECTIONS = [
  { id: 'overview', group: 'home' },
  { id: 'orders', group: 'orders' },
  { id: 'kitchen', group: 'kitchen' },
  { id: 'catalog', group: 'products' },
  { id: 'campaigns', group: 'marketing' },
  { id: 'sales', group: 'sales' },
  // The home page is the assistant, so both links show it.
  { id: 'assistant', group: 'home' },
  { id: 'connections', group: 'settings' },
] as const satisfies readonly { id: string; group: NavGroup['id'] }[]
export type Section = (typeof SECTIONS)[number]['id']

// The signed-in menu, with each item opening its section of this page.
export function demoNavigation(groups: NavGroup[]): NavGroup[] {
  return groups.flatMap((group) => {
    const section = SECTIONS.find((entry) => entry.group === group.id)
    return section ? [{ ...group, pages: [{ label: group.label, href: `#${section.id}` }] }] : []
  })
}

export const AREA_SECTION: Record<Area, `#${Section}`> = {
  orders: '#orders', kitchen: '#kitchen', products: '#catalog', marketing: '#campaigns', sales: '#sales', general: '#overview',
}

// Links the shared workspace components already use.
const INSIDE = new Map<string, Section>([
  ['requests', 'orders'], ['saved-drafts', 'campaigns'], ['manual-draft', 'campaigns'], ['sales-import', 'sales'],
])

// Null for links that belong to another part of the page, such as #early-access.
export function sectionFromHash(hash: string): Section | null {
  const name = hash.replace(/^#/, '')
  return SECTIONS.find(({ id }) => id === name)?.id ?? INSIDE.get(name) ?? null
}

export const TOUR: readonly { section: Section; title: string; text: string }[] = [
  {
    section: 'overview', title: 'Start with what needs doing',
    text: 'Home lists what needs you today: orders due, new requests, low stock and drafts to approve.',
  },
  {
    section: 'orders', title: 'Confirm an order',
    text: 'Choose Confirm on a request. You’ll see the email your customer would get before anything changes. No email is sent from this demo.',
  },
  {
    section: 'kitchen', title: 'Keep stock honest',
    text: 'Record waste for an ingredient and watch the amount on hand go down.',
  },
  {
    section: 'sales', title: 'See what sold',
    text: 'Read the report, then use Try a sample file to see how a register export is checked before it’s saved.',
  },
  {
    section: 'assistant', title: 'Ask, then check',
    text: 'The assistant is on your home page. Choose an example question. It can propose a change, but only you can confirm it.',
  },
]
