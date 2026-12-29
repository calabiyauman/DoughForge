import { usRegion } from '@/lib/trends/preferences'
import { readHours, readWeek } from '@/public/business-settings/hours.js'
import { previewProfile } from '@/public/business-settings/import.js'
import { WEEKDAYS, type BakeryHours, type Weekday } from './types'

export const PASTE_SOURCES = { google: 'Google Business Profile', facebook: 'Facebook' } as const
export type PasteSource = keyof typeof PASTE_SOURCES

export type Place = { city: string; region: string; zip: string }
export type OnboardingFind = {
  name: string
  place: Place | null
  hours: BakeryHours[] | null
  hoursText: string
  about: string
  // Contact details and links, kept for Business details once the bakery is saved.
  details: Record<string, string>
  notes: string[]
}

const KEPT = ['phone', 'email', 'address', 'website', 'google', 'facebook', 'instagram', 'tiktok', 'pinterest', 'youtube', 'orderUrl', 'services', 'category']

const clock = (minutes: number) => {
  const at = Math.min(minutes, 1439)
  return `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`
}

// Days the source leaves out are treated as closed, and the review says so.
export function hoursFrom(text: string): { hours: BakeryHours[]; split: boolean; unlisted: boolean } | null {
  const week = readWeek(text)
  if (!week || !week.some(day => day?.length)) return null
  const hours = WEEKDAYS.map((day, index): BakeryHours => {
    const open = week[index]
    if (!open?.length) return { day, closed: true, open: '07:00', close: '15:00' }
    return { day, closed: false, open: clock(open[0][0]), close: clock(open[open.length - 1][1]) }
  })
  return { hours, split: week.some(day => (day?.length ?? 0) > 1), unlisted: week.some(day => !day) }
}

export function placeFrom(text: string): Place | null {
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(/(?:^|,)\s*([A-Za-z][A-Za-z .'-]{1,60}?)\s*,\s*([A-Za-z]{2})\b\.?(?:\s*,?\s*(\d{5})(?:-\d{4})?)?/)
    const region = match && (match[3] || match[2] === match[2].toUpperCase()) ? usRegion(match[2]) : ''
    if (match && region) return { city: match[1].trim(), region, zip: match[3] ?? '' }
  }
  return null
}

export function findFrom(found: { key: string; value: string; unsure?: boolean }[], notes: string[] = []): OnboardingFind {
  const value = (key: string) => found.find(row => row.key === key)?.value ?? ''
  const said = [...notes]
  const hoursRow = found.find(row => row.key === 'hours' && !row.unsure) ?? found.find(row => row.key === 'hours')
  const read = hoursRow && !hoursRow.unsure ? hoursFrom(hoursRow.value) : null
  if (hoursRow && !read) said.push(`We couldn’t read these hours clearly: ${hoursRow.value.replace(/\s+/g, ' ')}. Set them below.`)
  if (read?.split) said.push('Some days have a break in the middle. We used the first opening and the last closing.')
  if (read?.unlisted) said.push('Days that weren’t listed are set to closed.')
  const address = value('address')
  return {
    name: value('name').slice(0, 80),
    place: address ? placeFrom(address) : null,
    hours: read?.hours ?? null,
    hoursText: read && hoursRow ? readHours(hoursRow.value).text : '',
    about: value('about').slice(0, 500),
    details: Object.fromEntries(KEPT.flatMap(key => value(key) ? [[key, value(key)]] : [])),
    notes: said,
  }
}

const DAY_LINE = /^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?:?$/i
const TIME_LINE = /^(closed|\d{1,2}(:\d{2})?\s*([ap]\.?m\.?)?\s*[-–—])/i

// Copied listings often put the day and its hours on separate lines.
function joinDayLines(text: string): string {
  const lines = text.split(/\r?\n/).map(line => line.replace(/[\u200b\u200e\u200f]/g, '').trim()).filter(Boolean)
  const joined: string[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/\s*\((today|holiday[^)]*)\)/i, '')
    if (DAY_LINE.test(line) && TIME_LINE.test(lines[i + 1] ?? '')) joined.push(`${line.replace(/:$/, '')} ${lines[++i]}`)
    else joined.push(line)
  }
  return joined.join('\n')
}

export function findInPaste(text: string, source: PasteSource): OnboardingFind {
  const tidy = joinDayLines(text)
  const found = previewProfile(tidy, PASTE_SOURCES[source])
  const result = findFrom(found)
  result.place ??= placeFrom(tidy)
  if (!result.name) {
    const first = tidy.split('\n')[0] ?? ''
    if (first.length <= 80 && /^[A-Za-z][^:@\d]{1,79}$/.test(first) && !/^(hours|about|overview|address|open|closed|mon|tue|wed|thu|fri|sat|sun)/i.test(first)
      && !placeFrom(first)) result.name = first
  }
  return result
}

export function hasFind(found: OnboardingFind): boolean {
  return !!(found.name || found.place || found.hours || found.about || Object.keys(found.details).length)
}

export type CopyTarget = 'open' | 'weekdays' | 'weekend' | 'all' | Weekday
const WEEKEND: readonly Weekday[] = ['saturday', 'sunday']

export function copyHours(hours: BakeryHours[], from: Weekday, to: CopyTarget): BakeryHours[] {
  const source = hours.find(({ day }) => day === from)
  if (!source || source.closed) return hours
  const groups: Record<string, (entry: BakeryHours) => boolean> = {
    open: entry => !entry.closed,
    weekdays: entry => !WEEKEND.includes(entry.day),
    weekend: entry => WEEKEND.includes(entry.day),
    all: () => true,
  }
  const wanted = groups[to] ?? ((entry: BakeryHours) => entry.day === to)
  return hours.map(entry => wanted(entry) ? { ...entry, closed: false, open: source.open, close: source.close } : entry)
}
