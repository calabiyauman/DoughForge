import { mayReceiveMarketing, type EarlyAccessRequest } from './types'
import { UTM_KEYS } from './utm'

// Spreadsheets run cells that start with these as formulas, including the full-width forms.
const FORMULA = /^[\s\uFEFF]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]|^[\t\r\n]/

function cell(value: string): string {
  return `"${(FORMULA.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`
}

// Only people who agreed to marketing and haven't unsubscribed.
export function marketingCsv(requests: readonly EarlyAccessRequest[], unsubscribeLink: (email: string) => string): string {
  const rows = requests.filter(mayReceiveMarketing).map(({ email, name, bakeryName, consent, createdAt, utm }) => [
    email, name, bakeryName, createdAt.toISOString(), consent?.at.toISOString() ?? '', consent?.version ?? '', unsubscribeLink(email),
    ...UTM_KEYS.map(key => utm?.[key] ?? ''),
  ])
  const header = ['Email', 'Name', 'Bakery', 'Joined', 'Agreed to marketing', 'Wording agreed to', 'Unsubscribe link', ...UTM_KEYS]
  // The byte order mark makes Excel read accented names correctly.
  return `\uFEFF${[header, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`
}
