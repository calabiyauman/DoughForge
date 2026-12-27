import type { EarlyAccessRequest } from './types'

// Spreadsheets run cells that start with these as formulas, including the full-width forms.
const FORMULA = /^[\s\uFEFF]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]|^[\t\r\n]/

function cell(value: string): string {
  return `"${(FORMULA.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`
}

export function earlyAccessCsv(requests: readonly EarlyAccessRequest[]): string {
  const rows = requests.map((row) => [
    row.createdAt.toISOString(), row.name, row.email, row.bakeryName, String(row.locations), row.pointOfSale, row.help,
    row.marketingOptIn ? 'Yes' : 'No', row.expiresAt.toISOString().slice(0, 10),
  ])
  const header = ['Requested', 'Name', 'Email', 'Bakery', 'Locations', 'Point of sale', 'Wants help with', 'Marketing updates', 'Deleted after']
  // The byte order mark makes Excel read accented names correctly.
  return `\uFEFF${[header, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`
}
