import { isArea, type Area } from '@/lib/workspace/areas'

// Rules for saved chats that both the server and the browser use.
export const CHAT_RETENTION_MONTHS = 12
export const MAX_SAVED_CHATS = 200
export const MAX_CHAT_MESSAGES = 200
export const MAX_TITLE_LENGTH = 80

export type ChatSummary = {
  id: string
  title: string
  area: Area
  areaChosen: boolean
  pinned: boolean
  lastUsedAt: string
}

export type ChatChanges = { title?: string; area?: Area; pinned?: boolean }

export type PastChange = {
  id: string
  summary: string
  at: string
  outcome: 'saved' | 'dismissed' | 'not-saved' | 'check' | 'expired'
}

const TOOL_AREAS: Record<string, Area> = {
  list_orders: 'orders', get_capacity: 'orders', get_invoices: 'orders', propose_order_change: 'orders', propose_order_ready: 'orders',
  get_production: 'kitchen', list_inventory: 'kitchen', list_recipes: 'kitchen', propose_ingredient: 'kitchen',
  propose_ingredient_cost: 'kitchen', propose_recipe: 'kitchen', propose_recipe_change: 'kitchen', propose_stock_change: 'kitchen', propose_waste: 'kitchen',
  list_catalog: 'products', propose_product: 'products', propose_product_change: 'products',
  list_campaigns: 'marketing', get_trends: 'marketing', propose_campaign_draft: 'marketing',
  get_sales: 'sales', get_report: 'sales', get_analytics: 'sales',
  get_bakery_profile: 'general',
  get_public_trends: 'marketing', plan_product: 'products', propose_planned_product: 'products', generate_image: 'marketing',
}

// What the assistant looked up says more about a chat than the page it began on. The last
// lookup wins, because a proposed change always comes last.
export function labelFor(page: Area, tools: string[]): Area {
  const used = tools.map(tool => TOOL_AREAS[tool]).filter((area): area is Area => !!area && area !== 'general')
  return used[used.length - 1] ?? page
}

// The start of the first message, cut at a word.
export function titleFrom(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim()
  if (line.length <= 60) return line
  const cut = line.slice(0, 60)
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 30)).trimEnd()}…`
}

// Null when the title can't be used.
export function cleanTitle(value: unknown): string | null {
  if (typeof value !== 'string' || /[\u0000-\u001f\u007f]/.test(value)) return null
  const title = value.trim()
  return title && title.length <= MAX_TITLE_LENGTH ? title : null
}

export function sortChats(chats: ChatSummary[]): ChatSummary[] {
  return [...chats].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.lastUsedAt.localeCompare(a.lastUsedAt))
}

export function filterChats(chats: ChatSummary[], search: string, area: Area | ''): ChatSummary[] {
  const wanted = search.trim().toLocaleLowerCase()
  return chats.filter(chat => (!area || chat.area === area) && chat.title.toLocaleLowerCase().includes(wanted))
}

// The browser's reading of one ChatKit thread from threads.list.
export function chatFromThread(value: unknown): ChatSummary | null {
  if (!value || typeof value !== 'object') return null
  const { id, title, metadata } = value as Record<string, unknown>
  if (typeof id !== 'string' || typeof title !== 'string' || !metadata || typeof metadata !== 'object') return null
  const { area, areaChosen, pinned, lastUsedAt } = metadata as Record<string, unknown>
  if (!isArea(area) || typeof lastUsedAt !== 'string' || !Number.isFinite(Date.parse(lastUsedAt))) return null
  return { id, title, area, areaChosen: areaChosen === true, pinned: pinned === true, lastUsedAt }
}
