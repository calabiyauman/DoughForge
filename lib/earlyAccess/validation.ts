import { isEmailAddress } from '@/lib/orderEmail/config'
import { WorkspaceValidationError } from '@/lib/workspace/errors'
import { isConsentVersion } from './consent'
import { TRAP_FIELD, type EarlyAccessInput } from './types'
import { cleanUtm } from './utm'

export function normalizeEmail(value: unknown): string {
  return typeof value === 'string' ? value.normalize('NFKC').trim().toLowerCase() : ''
}

export function cleanText(value: unknown): string {
  return typeof value === 'string' ? value.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim() : ''
}

export function parseEarlyAccess(value: unknown): EarlyAccessInput {
  const record = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
  // Not a pretend success: a browser that filled this in for someone needs to tell them.
  if (record[TRAP_FIELD]) {
    throw new WorkspaceValidationError(['Your request wasn’t saved because a hidden field was filled in. Turn off autofill for this form and try again.'])
  }

  const issues: string[] = []
  const text = (field: string, label: string, max: number) => {
    const result = cleanText(record[field])
    if (result.length > max) issues.push(`Keep ${label} to ${max} characters or fewer.`)
    return result
  }
  const email = normalizeEmail(record.email)
  if (!isEmailAddress(email)) issues.push('Enter an email address, such as name@example.com.')
  const name = text('name', 'your name', 80)
  const bakeryName = text('bakeryName', 'your bakery’s name', 120)
  if (issues.length) throw new WorkspaceValidationError(issues)
  // Only an explicit yes to a wording we know counts.
  const agreedTo = record.marketingOptIn === true && isConsentVersion(record.consentVersion) ? record.consentVersion : null
  // A bad campaign tag never stops someone joining.
  const utm = cleanUtm(record.utm)
  return { email, name, bakeryName, agreedTo, ...(utm && { utm }) }
}
