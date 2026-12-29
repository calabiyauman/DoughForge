import type { BakeryTone } from './types'

export const GOAL_PRESETS = [
  { label: 'Home bakery', orders: 10, sales: 400 },
  { label: 'Market stall', orders: 40, sales: 1200 },
  { label: 'Neighborhood shop', orders: 100, sales: 3000 },
  { label: 'Busy storefront', orders: 250, sales: 7500 },
] as const

export const NOTICE_PRESETS = [
  { label: 'Same day', hours: 4 },
  { label: '1 day', hours: 24 },
  { label: '2 days', hours: 48 },
  { label: '3 days', hours: 72 },
  { label: '1 week', hours: 168 },
] as const

export const SPECIALTIES = ['Sourdough', 'Custom cakes', 'Cookies', 'Pastries', 'Cupcakes', 'Pies', 'Gluten-free', 'Vegan', 'Wedding cakes', 'Coffee'] as const

export const TONE_EXAMPLES: Record<BakeryTone, string> = {
  Warm: 'Fresh from our oven this morning. Come say hello.',
  Direct: 'Baked today. Order by noon for pickup.',
  Playful: 'Warning: these disappear fast. Grab yours!',
}

export function goalSummary(orders: number, sales: number, openDays: number): string {
  if (!(orders > 0) || !(sales > 0)) return ''
  const money = (value: number) => value.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: value >= 100 ? 0 : 2 })
  const perDay = openDays > 0 ? ` That’s about ${Math.ceil(orders / openDays)} orders on each of your ${openDays} open days.` : ''
  return `About ${money(sales / orders)} per order, or ${money(sales * 52 / 12)} a month.${perDay}`
}

export function voiceDraft(tone: BakeryTone, bakery: string, city: string, specialties: readonly string[]): string {
  const name = bakery.trim() || 'our bakery'
  const where = city.trim() ? ` in ${city.trim()}` : ''
  const made = specialties.map(item => item.toLowerCase())
  const list = made.length > 1 ? `${made.slice(0, -1).join(', ')} and ${made[made.length - 1]}` : made[0] ?? 'fresh bakes'
  switch (tone) {
    case 'Warm': return `Welcome to ${name}${where}. We bake ${list} with care, and we love being part of your everyday treats and celebrations.`
    case 'Direct': return `${name}${where}. We make ${list}. Place your order ahead and pick it up fresh.`
    case 'Playful': return `Hi from ${name}${where}! We’re all about ${list}, a little flour on the counter and a lot of happy customers.`
    default: {
      const exhaustive: never = tone
      return exhaustive
    }
  }
}
