import type { Area } from './areas'
import { roleAllows } from './authorization'
import { addCalendarDays } from '@/lib/trends/dates'
import { buildIngredientNeeds } from './inventory'
import { openReminders, planOf } from './marketing'
import type { Campaign, Ingredient, MembershipRole, Recipe, RequestStatus } from './types'

const STOCK_DAYS = 7

interface DailyWork {
  role: MembershipRole
  requests: readonly {
    status: RequestStatus
    preferredDate: string
    items: readonly { catalogItemId: string; name: string; quantity: number }[]
  }[]
  campaigns: readonly Campaign[]
  reminderAnswers?: readonly { key: string; until: string }[]
  recipes: Recipe[]
  ingredients: Ingredient[]
  // In the bakery's time zone.
  today: string
}

export type TodayItem = { id: string; area: Area; text: string; href: string }

// In the bakery's time zone, so an owner checking in from elsewhere still sees her bakery's day.
export function greeting(now: Date, timezone: string): string {
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: timezone, hour: 'numeric', hourCycle: 'h23' }).format(now))
  if (hour < 12) return 'Good morning'
  return hour < 17 ? 'Good afternoon' : 'Good evening'
}

const count = (total: number, one: string, many: string) => (total === 1 ? `1 ${one}` : `${total} ${many}`)

// What needs someone today, most urgent first. Empty when nothing does.
export function todayItems({ role, requests, campaigns, reminderAnswers = [], recipes, ingredients, today }: DailyWork): TodayItem[] {
  const items: TodayItem[] = []
  const orders = '/workspace/shop#requests'
  const active = requests.filter(({ status }) => status === 'confirmed' || status === 'ready')

  const overdue = active.filter(({ preferredDate }) => preferredDate < today).length
  if (overdue) items.push({ id: 'overdue', area: 'orders', href: orders, text: `${count(overdue, 'order is', 'orders are')} past the pickup or delivery date` })

  const due = active.filter(({ preferredDate }) => preferredDate === today).length
  if (due) items.push({ id: 'due', area: 'orders', href: orders, text: `${count(due, 'order', 'orders')} due today` })

  const waiting = requests.filter(({ status }) => status === 'requested').length
  if (waiting) items.push({ id: 'requests', area: 'orders', href: orders, text: `${count(waiting, 'new request', 'new requests')} to answer` })

  // Only stock that orders already need. There is no reorder level to compare with.
  const through = addCalendarDays(today, STOCK_DAYS)
  const soon = active.filter(({ status, preferredDate }) => status === 'confirmed' && preferredDate >= today && preferredDate <= through)
  const toMake = new Map<string, { catalogItemId: string; name: string; quantity: number }>()
  for (const item of soon.flatMap((request) => request.items)) {
    const quantity = (toMake.get(item.catalogItemId)?.quantity ?? 0) + item.quantity
    toMake.set(item.catalogItemId, { catalogItemId: item.catalogItemId, name: item.name, quantity })
  }
  const short = buildIngredientNeeds([...toMake.values()], recipes, ingredients).ingredients.filter(({ shortfall }) => shortfall > 0)
  if (short.length) {
    const names = short.slice(0, 2).map(({ name }) => name).join(' and ')
    items.push({
      id: 'stock', area: 'kitchen', href: '/workspace/kitchen/ingredients',
      text: `Not enough ${names}${short.length > 2 ? ` and ${short.length - 2} more` : ''} for this week’s orders`,
    })
  }

  const drafts = campaigns.filter(({ status }) => status === 'draft').length
  if (drafts && roleAllows(role, 'approve-campaigns')) {
    items.push({ id: 'drafts', area: 'marketing', href: '/workspace/campaigns#saved-drafts', text: `${count(drafts, 'campaign draft', 'campaign drafts')} to approve` })
  }

  const planned = campaigns.filter((campaign) => planOf(campaign).plannedOn === today).length
  if (planned) items.push({ id: 'planned', area: 'marketing', href: '/workspace/calendar', text: `${count(planned, 'post', 'posts')} planned for today` })

  const reminders = openReminders({ campaigns, answers: reminderAnswers, today })
  if (reminders.length) {
    const [first] = reminders
    items.push({
      id: 'reminders', area: 'marketing', href: '/workspace/calendar#reminders',
      text: reminders.length === 1 ? first.text : `${first.text}, and ${reminders.length - 1} more to answer`,
    })
  }
  return items
}
