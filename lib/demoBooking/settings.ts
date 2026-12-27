import type { Db } from 'mongodb'
import { isCalendarDate } from '@/lib/workspace/calendarDate'
import { WorkspaceValidationError } from '@/lib/workspace/errors'
import { DEFAULT_SETTINGS, DEMO_METHODS, type DateRange, type DemoSettings, type WeeklyHours } from './types'
import { isTimeZone } from './when'

type SettingsDoc = DemoSettings & { _id: string }

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/
const MAX_HOURS = 28
const MAX_BLOCKED = 100

function isVideoLink(value: string): boolean {
  try {
    return value.length <= 500 && !/\s/.test(value) && new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

export function parseDemoSettings(value: unknown): DemoSettings {
  const input = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  const issues: string[] = []
  const whole = (field: string, label: string, min: number, max: number) => {
    const number = input[field]
    if (typeof number === 'number' && Number.isInteger(number) && number >= min && number <= max) return number
    issues.push(`${label} must be a whole number from ${min} to ${max}.`)
    return min
  }
  const rows = (field: string, max: number, label: string) => {
    const list: unknown[] = Array.isArray(input[field]) ? input[field] : []
    if (list.length > max) issues.push(`Use ${max} ${label} or fewer.`)
    return list.slice(0, max).map(row => (row ?? {}) as Record<string, unknown>)
  }

  const timeZone = isTimeZone(input.timeZone) ? input.timeZone : ''
  if (!timeZone) issues.push('Choose a time zone.')

  const hours: WeeklyHours[] = []
  for (const { day, from, to } of rows('hours', MAX_HOURS, 'sets of hours')) {
    if (typeof day !== 'number' || ![0, 1, 2, 3, 4, 5, 6].includes(day) || typeof from !== 'string' || typeof to !== 'string' || !CLOCK.test(from) || !CLOCK.test(to)) {
      issues.push('Fill in a start and end time for each set of hours.')
    } else if (from >= to) issues.push('Hours must end after they start.')
    else if (hours.some(other => other.day === day && from < other.to && to > other.from)) issues.push('Two sets of hours on the same day overlap.')
    else hours.push({ day, from, to })
  }

  const blocked: DateRange[] = []
  for (const { from, to } of rows('blocked', MAX_BLOCKED, 'blocked periods')) {
    if (typeof from !== 'string' || typeof to !== 'string' || !isCalendarDate(from) || !isCalendarDate(to)) issues.push('Fill in both dates for each blocked period.')
    else if (from > to) issues.push('A blocked period must end on or after the day it starts.')
    else blocked.push({ from, to })
  }

  const method = DEMO_METHODS.find(name => name === input.method)
  if (!method) issues.push('Choose how demos happen.')
  const videoLink = typeof input.videoLink === 'string' ? input.videoLink.trim() : ''
  if (videoLink && !isVideoLink(videoLink)) issues.push('The video link must start with https:// and have no spaces.')
  // Otherwise people would be booked in with no way to join.
  if (method === 'video' && hours.length && !videoLink) issues.push('Add your video link before opening hours for video demos.')

  const lengthMinutes = whole('lengthMinutes', 'Demo length', 10, 240)
  const gapMinutes = whole('gapMinutes', 'The gap between demos', 0, 240)
  const noticeHours = whole('noticeHours', 'Notice', 0, 336)
  const daysAhead = whole('daysAhead', 'How far ahead people can book', 1, 90)
  if (issues.length || !method) throw new WorkspaceValidationError([...new Set(issues)])
  hours.sort((a, b) => a.day - b.day || (a.from < b.from ? -1 : 1))
  blocked.sort((a, b) => a.from < b.from ? -1 : 1)
  return { timeZone, hours, blocked, method, videoLink, lengthMinutes, gapMinutes, noticeHours, daysAhead }
}

export async function demoSettings(db: Db): Promise<DemoSettings> {
  const saved = await db.collection<SettingsDoc>('demoSettings').findOne({ _id: 'demo' })
  if (!saved) return DEFAULT_SETTINGS
  const { _id, ...settings } = saved
  return settings
}

export async function saveDemoSettings(db: Db, settings: DemoSettings): Promise<void> {
  await db.collection<SettingsDoc>('demoSettings').replaceOne({ _id: 'demo' }, settings, { upsert: true })
}
