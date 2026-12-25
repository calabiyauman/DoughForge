import {
  BAKERY_TONES,
  WEEKDAYS,
  type BakeryHours,
  type BakeryTone,
  type CampaignDraftInput,
  type OnboardingInput,
  type Weekday,
} from '@/lib/workspace/types'
import { WorkspaceValidationError } from '@/lib/workspace/errors'

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/
const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/
const TIMEZONE_PATTERN = /^[A-Za-z0-9_+\-/]+$/

function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new WorkspaceValidationError(['Expected a JSON object.'])
  }
  return value as Record<string, unknown>
}

function readString(record: Record<string, unknown>, key: string, issues: string[], max: number): string {
  const value = record[key]
  if (typeof value !== 'string') {
    issues.push(`${key} must be a string.`)
    return ''
  }
  const trimmed = value.trim()
  if (!trimmed) {
    issues.push(`${key} is required.`)
  } else if (trimmed.length > max) {
    issues.push(`${key} must be ${max} characters or fewer.`)
  }
  return trimmed
}

function isWeekday(value: string): value is Weekday {
  return (WEEKDAYS as readonly string[]).includes(value)
}

function isTone(value: string): value is BakeryTone {
  return (BAKERY_TONES as readonly string[]).includes(value)
}

export function defaultHours(): BakeryHours[] {
  return WEEKDAYS.map((day) => ({
    day,
    closed: day === 'sunday',
    open: '07:00',
    close: '15:00',
  }))
}

export function parseOnboardingInput(value: unknown): OnboardingInput {
  const record = asRecord(value)
  const issues: string[] = []
  const name = readString(record, 'name', issues, 80)
  const timezone = readString(record, 'timezone', issues, 64)
  if (timezone && !TIMEZONE_PATTERN.test(timezone)) {
    issues.push('timezone must be an IANA-style name such as America/New_York.')
  }

  const toneValue = typeof record.tone === 'string' ? record.tone.trim() : ''
  if (!isTone(toneValue)) {
    issues.push('tone must be Warm, Direct, or Playful.')
  }

  const brandingRecord = record.branding && typeof record.branding === 'object' && !Array.isArray(record.branding)
    ? (record.branding as Record<string, unknown>)
    : null
  const primaryColor = brandingRecord && typeof brandingRecord.primaryColor === 'string'
    ? brandingRecord.primaryColor.trim()
    : ''
  if (!COLOR_PATTERN.test(primaryColor)) {
    issues.push('branding.primaryColor must be a hex color such as #354edb.')
  }

  const hours = parseHours(record.hours, issues)
  const locations = parseLocations(record.locations, issues)

  if (issues.length > 0) {
    throw new WorkspaceValidationError(issues)
  }

  return {
    name,
    timezone,
    tone: toneValue as BakeryTone,
    branding: { primaryColor },
    hours,
    locations,
  }
}

function parseHours(value: unknown, issues: string[]): BakeryHours[] {
  if (!Array.isArray(value) || value.length !== WEEKDAYS.length) {
    issues.push('hours must include every weekday.')
    return defaultHours()
  }

  const seen = new Set<string>()
  const hours: BakeryHours[] = []
  for (const entry of value) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      issues.push('Each hours entry must be an object.')
      continue
    }
    const record = entry as Record<string, unknown>
    const day = typeof record.day === 'string' ? record.day : ''
    if (!isWeekday(day) || seen.has(day)) {
      issues.push('hours must use each weekday once.')
      continue
    }
    seen.add(day)
    const closed = record.closed === true
    const open = typeof record.open === 'string' ? record.open : ''
    const close = typeof record.close === 'string' ? record.close : ''
    if (!closed && (!TIME_PATTERN.test(open) || !TIME_PATTERN.test(close))) {
      issues.push(`${day} needs open and close times in HH:MM.`)
    }
    hours.push({ day, closed, open: closed ? '' : open, close: closed ? '' : close })
  }

  if (seen.size !== WEEKDAYS.length) {
    issues.push('hours must include every weekday.')
  }
  return hours
}

function parseLocations(value: unknown, issues: string[]): OnboardingInput['locations'] {
  if (!Array.isArray(value) || value.length === 0) {
    issues.push('Add at least one bakery location.')
    return []
  }
  if (value.length > 8) {
    issues.push('A bakery can have at most 8 locations in this milestone.')
  }

  return value.map((entry, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      issues.push(`locations[${index}] must be an object.`)
      return { name: '', city: '', region: '' }
    }
    const record = entry as Record<string, unknown>
    const name = typeof record.name === 'string' ? record.name.trim() : ''
    const city = typeof record.city === 'string' ? record.city.trim() : ''
    const region = typeof record.region === 'string' ? record.region.trim() : ''
    if (!name || !city || !region) {
      issues.push(`locations[${index}] needs a name, city, and region.`)
    }
    return { name, city, region }
  })
}

export function parseCampaignDraftInput(value: unknown): CampaignDraftInput {
  const record = asRecord(value)
  const issues: string[] = []
  const title = readString(record, 'title', issues, 120)
  const detail = typeof record.detail === 'string' ? record.detail.trim() : ''
  if (typeof record.detail !== 'string') {
    issues.push('detail must be a string.')
  } else if (detail.length > 2000) {
    issues.push('detail must be 2000 characters or fewer.')
  }
  if (issues.length > 0) {
    throw new WorkspaceValidationError(issues)
  }
  return { title, detail }
}

export function parseBakeryId(value: unknown): string | undefined {
  if (value == null || value === '') return undefined
  if (typeof value !== 'string' || !value.trim()) {
    throw new WorkspaceValidationError(['bakeryId must be a string.'])
  }
  return value.trim()
}
