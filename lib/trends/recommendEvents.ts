import type { EventPreferences } from '@/lib/workspace/types'
import type { EventScan } from './localEvents'
import { vendorGuide } from './vendorGuide'

export type Opportunity = {
  name: string
  place: string
  start: string | null
  end?: string
  status: string
  miles: number
  why: string
  fee: string
  note: string
  milestones: { date: string; label: string }[]
  links: [string, string][]
  url?: string
  county?: string
}

function distance({ lat, lon }: { lat: number; lon: number }, [latitude, longitude]: [number, number]) {
  const rad = Math.PI / 180
  const hav = Math.sin((latitude - lat) * rad / 2) ** 2 +
    Math.cos(lat * rad) * Math.cos(latitude * rad) * Math.sin((longitude - lon) * rad / 2) ** 2
  return 7918 * Math.asin(Math.min(1, Math.sqrt(hav)))
}

export function recommendEvents(today: string, prefs: EventPreferences, center: { lat: number; lon: number }, scan?: EventScan) {
  const { checked, stale, listings } = vendorGuide(today)
  const groups: Record<'near' | 'stretch' | 'updates', Opportunity[]> = { near: [], stretch: [], updates: [] }
  const max = prefs.stretch ?? prefs.miles
  const known = new Set<string>()
  const rank = new Map<Opportunity, number>()
  const priority = { attendance: 0, estimate: 1, fit: 2, scale: 3 }
  for (const lead of listings) {
    const miles = distance(center, lead.center)
    if (!(miles <= max)) continue
    known.add(lead.name.toLowerCase() + lead.start)
    const open = lead.status === 'Apply now'
    const inactive = ['Closed', 'Underway', 'Pending'].includes(lead.status)
    if (miles > prefs.miles && (!lead.evidence || inactive || !lead.start)) continue
    const item: Opportunity = {
      ...lead, miles, why: lead.evidence?.detail ?? (open ? 'Food application listed. Check menu fit.' : 'Check the organizer’s terms.'),
    }
    rank.set(item, (open ? 0 : 5) + (lead.evidence ? priority[lead.evidence.kind] : 4))
    groups[miles > prefs.miles ? 'stretch' : inactive ? 'updates' : 'near'].push(item)
  }

  // Repeated listings at the same venue can spread prep across several dates.
  // This is a scheduling signal only, never evidence of crowds or acceptance.
  const events = (scan?.events ?? []).filter(e => e.start >= today && e.miles >= 0 && e.miles <= max &&
    !known.has(e.name.toLowerCase() + e.start))
  const repeats = new Map<string, Set<string>>()
  const series = (e: typeof events[number]) => `${e.name}|${e.place}`.toLowerCase()
  for (const e of events) {
    const dates = repeats.get(series(e)) ?? new Set<string>()
    dates.add(e.start)
    repeats.set(series(e), dates)
  }
  for (const e of events) {
    const count = repeats.get(series(e))!.size
    const fit = /\b(farmers?'? markets?|food|bakery|bread|chocolate|dessert|baking|pastry|pastries|sweets?|cookies?)\b/i.test(e.name)
    const beyond = e.miles > prefs.miles
    if (beyond && (!e.source || !fit || count < 3 || e.start <= today)) continue
    const links: Opportunity['links'] = [['Via Suumer', e.url]]
    if (e.source) links.unshift(['Event source', e.source])
    const item: Opportunity = {
      ...e, end: e.start, status: 'Event lead', links, milestones: [],
      why: (fit ? 'Food or market theme in title. ' : '') +
        (count > 1 ? `${count} listed dates at this venue. Ask about a series booking. ` : '') + 'Attendance unknown.',
      fee: 'Fee, deadline and vendor availability unknown',
      note: 'Public event only. Confirm dates, bakery eligibility and application with the organizer.',
    }
    rank.set(item, fit && count >= 3 ? 10 : fit ? 11 : 12)
    groups[beyond ? 'stretch' : 'near'].push(item)
  }
  function nextAction(item: Opportunity) {
    return item.milestones.find(m => m.date >= today)?.date ?? '9999'
  }
  for (const items of Object.values(groups)) {
    items.sort((a, b) => rank.get(a)! - rank.get(b)! || nextAction(a).localeCompare(nextAction(b)) ||
      a.miles - b.miles || (a.start ?? '').localeCompare(b.start ?? ''))
  }
  return { ...groups, checked, stale }
}
