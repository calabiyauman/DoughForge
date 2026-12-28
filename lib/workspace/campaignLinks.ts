import { isCalendarDate } from './calendarDate'

// Other pages open the Campaigns page ready to work, for example "Plan a post" on a photo.
// "edit" opens the form for a campaign and "open" shows it in the list.
const FIELDS = ['new', 'edit', 'open', 'date', 'photo', 'topic', 'title'] as const
export type CampaignStart = Partial<Record<(typeof FIELDS)[number], string>>

export function campaignLink(start: CampaignStart = {}): string {
  const query = new URLSearchParams(FIELDS.flatMap((field) => start[field] ? [[field, start[field]]] : [])).toString()
  return `/workspace/campaigns${query && `?${query}`}`
}

// The demo keeps these after "#campaigns?", because its sections share one page.
export function readCampaignStart({ search, hash }: { search: string; hash: string }): CampaignStart | null {
  const query = new URLSearchParams(search || hash.split('?')[1] || '')
  const start: CampaignStart = {}
  for (const field of FIELDS) {
    const value = query.get(field)?.trim().slice(0, 100)
    if (value) start[field] = value
  }
  if (start.date && !isCalendarDate(start.date)) delete start.date
  return Object.keys(start).length ? start : null
}
