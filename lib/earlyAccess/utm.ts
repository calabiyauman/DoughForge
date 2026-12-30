// Safe for the browser: no server imports here. The server cleans the tags again.

export const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'] as const
export type UtmKey = typeof UTM_KEYS[number]
export type UtmTags = Partial<Record<UtmKey, string>>

export const UTM_MAX_LENGTH = 100
// Kept for this tab only, so the tags survive a visit to another page before the form.
export const UTM_STORAGE_KEY = 'df-early-access-utm-v1'

// DoughForge's own public pages where a tagged link may land. Bakery shops and sites are left out.
const ENTRY_PAGES = ['/', '/about', '/demo', '/shop', '/site', '/cutter', '/recipe-lab', '/sign-in', '/sign-up']
export const isUtmEntryPage = (path: string) => ENTRY_PAGES.includes(path)

// Ad tools put spaces, bars and brackets in campaign names. Markup and quotes are dropped.
const UNWANTED = /[^\p{L}\p{M}\p{N} ._+|:/&(),#%'-]+/gu

function cleanTag(value: unknown): string {
  if (typeof value !== 'string') return ''
  const text = value.slice(0, 1_000).normalize('NFKC')
  // An email address in a link is personal data, so the whole tag is left out.
  if (text.includes('@')) return ''
  const cleaned = text.replace(/\s+/g, ' ').replace(UNWANTED, '').replace(/ {2,}/g, ' ').trim()
  return Array.from(cleaned).slice(0, UTM_MAX_LENGTH).join('').trim()
}

// Only the five known tags. Anything unusable is left out, and null means none were left.
export function cleanUtm(value: unknown): UtmTags | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  const tags: UtmTags = {}
  for (const key of UTM_KEYS) {
    const tag = cleanTag(Object.prototype.hasOwnProperty.call(record, key) ? record[key] : undefined)
    if (tag) tags[key] = tag
  }
  return Object.keys(tags).length ? tags : null
}

export function utmFromSearch(search: string): UtmTags | null {
  const query = new URLSearchParams(search)
  return cleanUtm(Object.fromEntries(UTM_KEYS.map(key => [key, query.get(key)])))
}

type TabStorage = Pick<Storage, 'getItem' | 'setItem'>

function tabStorage(): TabStorage | null {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

// The tags in this address, or else the ones this tab arrived with. A new tagged link replaces
// the whole earlier set, so two campaigns are never mixed.
export function rememberUtm(search = window.location.search, storage: TabStorage | null = tabStorage()): UtmTags | null {
  const current = utmFromSearch(search)
  try {
    if (current) {
      storage?.setItem(UTM_STORAGE_KEY, JSON.stringify(current))
      return current
    }
    const kept = storage?.getItem(UTM_STORAGE_KEY)
    return kept ? cleanUtm(JSON.parse(kept)) : null
  } catch {
    return current
  }
}
