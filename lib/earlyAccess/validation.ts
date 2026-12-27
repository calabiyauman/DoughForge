import { isEmailAddress } from '@/lib/orderEmail/config'
import { WorkspaceValidationError } from '@/lib/workspace/errors'
import { MAX_HELP, MAX_LOCATIONS, POINTS_OF_SALE, TRAP_FIELD, type EarlyAccessInput } from './types'

export function normalizeEmail(value: unknown): string {
  return typeof value === 'string' ? value.normalize('NFKC').trim().toLowerCase() : ''
}

function clean(value: unknown): string {
  return typeof value === 'string' ? value.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim() : ''
}

export function parseEarlyAccess(value: unknown): EarlyAccessInput {
  const record = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
  // Not a pretend success: a browser that filled this in for someone needs to tell them.
  if (record[TRAP_FIELD]) {
    throw new WorkspaceValidationError(['Your request wasn’t saved because a hidden field was filled in. Turn off autofill for this form and try again.'])
  }

  const issues: string[] = []
  const text = (field: string, label: string, max: number, required = true) => {
    const result = clean(record[field])
    if (required && !result) issues.push(`Enter ${label}.`)
    if (result.length > max) issues.push(`Keep ${label} to ${max} characters or fewer.`)
    return result
  }
  const name = text('name', 'your name', 80)
  const email = normalizeEmail(record.email)
  if (!isEmailAddress(email)) issues.push('Enter an email address, such as name@example.com.')
  const bakeryName = text('bakeryName', 'your bakery’s name', 120)
  const locations = Number(record.locations)
  if (!Number.isInteger(locations) || locations < 1 || locations > MAX_LOCATIONS) {
    issues.push(`Enter a number of locations from 1 to ${MAX_LOCATIONS}.`)
  }
  const pointOfSale = POINTS_OF_SALE.find((entry) => entry === record.pointOfSale)
  if (!pointOfSale) issues.push('Choose your point of sale.')
  const help = text('help', 'what you want help with', MAX_HELP, false)
  if (issues.length || !pointOfSale) throw new WorkspaceValidationError(issues)
  // Only an explicit yes counts.
  return { name, email, bakeryName, locations, pointOfSale, help, marketingOptIn: record.marketingOptIn === true }
}
