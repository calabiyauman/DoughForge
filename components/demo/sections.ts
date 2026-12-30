import type { NavGroup } from '@/lib/workspace/navigation'

// Each demo section stands in for a workspace page, and takes its name from the real menu.
export const SECTIONS = [
  { id: 'overview', path: '/workspace' },
  { id: 'orders', path: '/workspace/shop' },
  { id: 'inbox', path: '/workspace/inbox' },
  { id: 'kitchen', path: '/workspace/kitchen' },
  { id: 'ingredients', path: '/workspace/kitchen/ingredients' },
  { id: 'recipes', path: '/workspace/kitchen/recipes' },
  { id: 'recipe-lab', path: '/workspace/kitchen/recipe-lab' },
  { id: 'history', path: '/workspace/kitchen/history' },
  { id: 'catalog', path: '/workspace/products' },
  { id: 'cutter', path: '/workspace/products/cutter' },
  { id: 'campaigns', path: '/workspace/campaigns' },
  { id: 'calendar', path: '/workspace/calendar' },
  { id: 'photos', path: '/workspace/photos' },
  { id: 'trends', path: '/workspace/trends' },
  { id: 'sales', path: '/workspace/sales' },
  { id: 'sales-import', path: '/workspace/sales/import' },
  // The home page is the assistant, so both links show it.
  { id: 'assistant', path: '/workspace' },
  { id: 'connections', path: '/workspace/connections' },
] as const
export type Section = (typeof SECTIONS)[number]['id']

// The signed-in menu and tabs, with each page opening its section here. Pages about the
// bakery's own account, such as Support, have nothing to show and are left out.
export function demoNavigation(groups: NavGroup[]): NavGroup[] {
  return groups.map((group) => ({
    ...group,
    pages: group.pages.flatMap(({ label, href }) => {
      const section = SECTIONS.find(({ path }) => path === href)
      return section ? [{ label, href: `#${section.id}` }] : []
    }),
  })).filter(({ pages }) => pages.length > 0)
}

// Places inside a section that have their own links.
const INSIDE = new Map<string, Section>([
  ['requests', 'orders'], ['add', 'catalog'], ['saved-drafts', 'campaigns'], ['manual-draft', 'campaigns'], ['reminders', 'calendar'],
  ['planner', 'trends'], ['popular', 'trends'], ['videos', 'trends'], ['ideas', 'trends'],
])

// Null for links that belong to another part of the page, such as #early-access.
export function sectionFromHash(hash: string): Section | null {
  const name = hash.replace(/^#/, '').split('?')[0]
  return SECTIONS.find(({ id }) => id === name)?.id ?? INSIDE.get(name) ?? null
}

// Where a workspace link goes in the demo.
export function demoLink(link: string): string {
  const { pathname, search, hash } = new URL(link, 'https://demo.invalid')
  if (sectionFromHash(hash)) return hash
  const section = SECTIONS.find(({ path }) => path === pathname)
  return section ? `#${section.id}${search}` : '#overview'
}

export const TOUR: readonly { section: Section; title: string; text: string }[] = [
  {
    section: 'overview', title: 'Start with what needs doing',
    text: 'Home lists what needs you today: orders due, new requests, low stock, and posts planned for today.',
  },
  {
    section: 'orders', title: 'Confirm an order',
    text: 'Choose Confirm on a request. You’ll see the email your customer would get before anything changes. No email is sent from this demo.',
  },
  {
    section: 'inbox', title: 'Answer a Messenger message',
    text: 'Open Inbox, choose Maya Sample, then Suggest a reply. Review it and approve it. This demo never sends a real message.',
  },
  {
    section: 'ingredients', title: 'Keep stock honest',
    text: 'Record waste for an ingredient and watch the amount on hand go down.',
  },
  {
    section: 'calendar', title: 'Plan your posts',
    text: 'Choose a day, then Plan a post. Add a photo and your words, and it shows up here on that day.',
  },
  {
    section: 'sales', title: 'See what sold',
    text: 'Read the report. Then open Import sales and use Try a sample file to see how a register export is checked before it’s saved.',
  },
  {
    section: 'assistant', title: 'Ask, then check',
    text: 'The assistant is on your home page. Type a question or choose a starter. It can propose a change, but only you can confirm it.',
  },
]
