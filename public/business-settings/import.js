import { readHours } from './hours.js'
import { fields, isObject, linkFields, normalizeField, own, platform, sources } from './profile.js'

export const maxBytes = 128 * 1024
const aliases = new Map()
const compact = value => value.toLowerCase().replace(/[^a-z0-9]/g, '')
for (const [key, [label]] of Object.entries(fields)) {
  aliases.set(compact(label), key)
  aliases.set(key.toLowerCase(), key)
}
for (const [key, labels] of Object.entries({
  name: ['title', 'businessName', 'pageName', 'fullName', 'displayName', 'nickname', 'FN', 'ORG'],
  category: ['primaryCategory', 'categoryName'],
  about: ['bio', 'biography', 'bioDescription', 'description', 'intro', 'summary'],
  contact: ['contactName'],
  address: ['streetAddress', 'formattedAddress', 'ADR'],
  phone: ['phoneNumber', 'telephone', 'tel', 'primaryPhone', 'mobile'],
  website: ['websiteUri', 'externalUrl', 'url', 'sameAs', 'link', 'X-SOCIALPROFILE'],
  google: ['mapsUri', 'mapsUrl', 'googleBusiness', 'googleMaps'],
  hours: ['openingHours', 'regularHours', 'opening hours text'],
  services: ['specialties', 'products', 'serviceOptions'],
  ordering: ['how to order', 'orders', 'ordering instructions'],
  notice: ['lead time', 'advance notice'],
  orderUrl: ['order online', 'orderingUrl'],
})) for (const label of labels) aliases.set(compact(label), key)

const list = value => Array.isArray(value) ? value : [value]
const string = value => typeof value === 'string' ? value : ''
const day = value => string(value).split('/').pop().slice(0, 3).toLowerCase().replace(/^./, c => c.toUpperCase())
function clock(value) {
  if (!isObject(value)) return string(value)
  if (!Number.isInteger(value.hours ?? 0) || !Number.isInteger(value.minutes ?? 0)) return ''
  return [value.hours ?? 0, value.minutes ?? 0].map(n => String(n).padStart(2, '0')).join(':')
}

function schedule(periods) {
  // Dated entries are holidays or one season, not the usual week.
  return list(periods).filter(period => isObject(period) && !period.validFrom && !period.validThrough).slice(0, 21).map(period => {
    const days = list(period.openDay ?? period.dayOfWeek).map(day).filter(Boolean).join(', ')
    const opens = clock(period.openTime ?? period.opens)
    const closes = clock(period.closeTime ?? period.closes)
    const end = period.closeDay && period.closeDay !== period.openDay ? `${day(period.closeDay)} ` : ''
    if (days && !(opens && closes)) return `${days} hours unclear`
    return days ? `${days} ${opens}–${end}${closes}` : ''
  }).filter(Boolean).join('\n')
}

// Only follow known profile containers. Don't mine posts, contacts, comments or followers.
const containers = new Set(['profile', 'profilemap', 'profileinformation', 'personalprofile', 'profileuser',
  'stringmapdata', 'businessprofile', 'businessinformation', 'location', 'locations', 'page', 'pagedata',
  'pageinformation', 'pageinfo', 'pages', 'phonenumbers', 'categories', 'metadata', 'graph'])
/**
 * @param {unknown} data
 * @param {(key: string, value: string) => void} suggest
 */
export function readStructured(data, suggest, depth = 0) {
  if (depth > 8) return
  for (const record of list(data).slice(0, 20)) {
    if (!isObject(record)) continue
    if (record['@type'] && !list(record['@type']).some(type =>
      /^(Bakery|Organization|LocalBusiness|Restaurant|FoodEstablishment|Store|CafeOrCoffeeShop)$/i.test(string(type)))) continue
    for (const [label, raw] of Object.entries(record)) {
      const id = compact(label)
      const value = isObject(raw) && typeof raw.value === 'string' ? raw.value : raw
      if (containers.has(id) && typeof value === 'object') {
        readStructured(value, suggest, depth + 1)
      } else if ((id === 'address' || id === 'storefrontaddress') && isObject(value)) {
        suggest('address', [...list(value.addressLines ?? value.streetAddress), value.locality ?? value.addressLocality,
          value.administrativeArea ?? value.addressRegion, value.postalCode, value.regionCode ?? value.addressCountry]
          .map(string).filter(Boolean).join(', '))
      } else if (id === 'openinghoursspecification' || (id === 'regularhours' && isObject(value))) {
        suggest('hours', schedule(value.periods ?? value))
      } else if (id === 'primarycategory' && isObject(value)) {
        suggest('category', string(value.displayName))
      } else if (id === 'name' && /^locations\//.test(string(value))) {
        continue // Google resource identifier, not the display name.
      } else if (id === 'emails' && Array.isArray(value)) {
        for (const email of value.slice(0, 10)) suggest('email', string(email))
      } else if (id === 'hours' && isObject(value)) {
        const shifts = []
        for (const [slot, open] of Object.entries(value)) {
          if (!/^(mon|tue|wed|thu|fri|sat|sun)_\d_open$/i.test(slot)) continue
          const close = string(value[slot.replace(/open$/i, 'close')])
          if (string(open)) shifts.push(close ? `${day(slot)} ${open}–${close}` : `${day(slot)} hours unclear`)
        }
        suggest('hours', shifts.join('\n'))
      } else if (id === 'username' || id === 'handle') {
        suggest('handle', string(value))
      } else {
        const key = aliases.get(id)
        if (!key) continue
        if (key === 'hours' && Array.isArray(value)) suggest(key, value.map(string).filter(Boolean).join('\n'))
        else for (const entry of list(value).slice(0, 20)) suggest(key, string(entry))
      }
    }
  }
}

function decode(text) {
  const entities = { amp: '&', quot: '"', apos: "'", '#39': "'", nbsp: ' ' }
  return text.replace(/&(amp|quot|apos|#39|nbsp);/gi, (_, name) => entities[name.toLowerCase()])
}

// Parse inert metadata as strings, never instantiate a document or load page resources.
function readMetadata(text, suggest) {
  for (const tag of text.matchAll(/<meta\b[^>]{1,2048}>/gi)) {
    const attrs = new Map()
    for (const match of tag[0].matchAll(/(property|name|content)\s*=\s*(["'])(.*?)\2/gi)) {
      attrs.set(match[1].toLowerCase(), decode(match[3]))
    }
    const key = (attrs.get('property') || attrs.get('name') || '').replace(/^(og|twitter):/i, '')
    suggest(aliases.get(compact(key)), attrs.get('content'))
  }
  for (const match of text.matchAll(/<script\b[^>]{0,500}application\/ld\+json[^>]{0,200}>([^<]+)<\/script>/gi)) {
    try { readStructured(JSON.parse(match[1]), suggest) } catch { /* Ignore malformed embedded metadata. */ }
  }
  suggest('name', decode(text.match(/<title>([^<]{1,120})<\/title>/i)?.[1] || ''))
}

function readLines(text, suggest, card) {
  const hours = []
  const lines = (card ? text.replace(/\r?\n[ \t]/g, '') : text).split(/\r?\n/)
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    let trimmed = line.trim()
    if (!card && /^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?:?$/i.test(trimmed)) {
      const next = lines[index + 1]?.trim() ?? ''
      if (/^(closed|\d{1,2}(:\d{2})?\s*([ap]\.?m\.?)?\s*[-–—])/i.test(next)) {
        trimmed = `${trimmed.replace(/:$/, '')} ${next}`
        index++
      }
    }
    if (!trimmed || trimmed.length > 1200) continue
    const pair = card ? trimmed.match(/^([^:]{1,180}):\s*(.+)$/) : trimmed.match(/^([^:=]{1,70})\s*[:=]\s*(.+)$/)
    if (pair) {
      const label = compact(pair[1].split(';')[0].replace(/^item\d+\./i, ''))
      const key = aliases.get(label)
      if (key || label === 'username' || label === 'handle') {
        let value = pair[2].replace(/^(?:tel|mailto):/i, '')
        if (card) value = value.replace(/\\([,;])/g, '$1').replace(/\\n/gi, '\n')
        if (card && key === 'address') value = value.split(';').filter(Boolean).join(', ')
        suggest(key || 'handle', value)
        continue
      }
    }
    if (card || /\b(password|token|secret|bearer)\b/i.test(trimmed)) continue
    if (/^(?:mon|tue|wed|thu|fri|sat|sun|daily)\w*\b.*(?:\d|closed)/i.test(trimmed)) hours.push(trimmed)
    if (/^@[\w.-]+$/.test(trimmed)) suggest('handle', trimmed)
    const plain = trimmed.replace(/(?:https?:\/\/|www\.)[^\s<>"']+/gi, url => {
      suggest('website', url.replace(/[),.;]+$/, ''))
      return ' '
    })
    for (const match of plain.matchAll(/[\w.+-]{1,100}@[\w.-]{1,100}\.[a-z]{2,20}/gi)) suggest('email', match[0])
    const street = plain.match(/\b\d{1,6} [^\n@]{3,90}?,? [A-Z][A-Za-z .'-]{1,40},? [A-Z]{2},? \d{5}(?:-\d{4})?\b/)
    if (street) suggest('address', street[0])
    for (const match of plain.matchAll(/\+?\d[\d ().-]{5,30}\d/g)) suggest('phone', match[0])
    if (/^[\w.-]+\.[a-z]{2,}(?:\/\S*)?$/i.test(trimmed)) suggest('website', trimmed)
    if (/^[^@:\/]{2,100}\b(?:bakery|bakes|cakes|cookies|patisserie|bread)$/i.test(trimmed)) suggest('name', trimmed)
  }
  suggest('hours', hours.join('\n'))
}

function comparable(key, value) {
  if (linkFields.includes(key)) {
    const url = value.replace('://www.', '://').replace(/\/$/, '')
    return ['instagram', 'tiktok', 'pinterest', 'facebook'].includes(key) ? url.toLowerCase() : url
  }
  if (key === 'hours') value = readHours(value).text
  // The same number with and without the North American country code.
  if (key === 'phone') return value.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '')
  if (key === 'address') value = value.replace(/[,.]/g, ' ')
  return value.toLowerCase().replace(/\s+/g, ' ')
}

/**
 * Gathers usable values once each, in the order suggested. Unusable ones are dropped without echoing them.
 * @param {string} source
 */
export function collector(source) {
  /** @type {Array<{key: string, value: string, source: string, from?: string, unsure?: boolean}>} */
  const found = []
  const seen = new Set()
  /** @param {string} key @param {string} raw @param {{from?: string, unsure?: boolean}} [detail] */
  function suggest(key, raw, detail) {
    if (!key || !raw || typeof raw !== 'string') return
    // A long list of one detail must not crowd out the others.
    if (found.length >= 48 && found.some(row => row.key === key)) return
    if (key === 'handle') {
      key = source.toLowerCase()
      if (!linkFields.includes(key)) return
      raw = '@' + raw.trim().replace(/^@/, '')
    }
    if (!own(fields, key)) return
    try {
      const value = normalizeField(key, raw)
      if (!value) return
      if (key === 'website') key = platform(new URL(value).hostname) || key
      if (linkFields.includes(key)) normalizeField(key, value)
      const identity = `${key}:${comparable(key, value)}`
      if (seen.has(identity)) return
      seen.add(identity)
      found.push({ key, value, source, ...detail })
    } catch { /* Ignore unusable fields without echoing the source. */ }
  }
  return { found, suggest }
}

/**
 * Leaves out anything that matches what is already there.
 * @param {ReturnType<typeof collector>['found']} found
 * @param {Record<string, string|undefined>} current
 */
export function compareProfile(found, current) {
  return found.flatMap(row => {
    const before = current[row.key]?.trim() || ''
    let canonical = before
    try { canonical = normalizeField(row.key, before) } catch { /* Preserve unsaved edits for review. */ }
    return comparable(row.key, canonical) === comparable(row.key, row.value) ? [] : [{ ...row, current: before, conflict: !!before }]
  })
}

/** @param {string} text @param {string} source @param {Record<string, string|undefined>} [current] */
export function previewProfile(text, source, current = {}) {
  if (!sources.includes(source) || typeof text !== 'string' || !text.trim()) throw Error('Paste business details or choose a file.')
  if (new TextEncoder().encode(text).length > maxBytes) throw Error('Use a profile excerpt up to 128 KB.')
  const card = /^BEGIN:VCARD/im.test(text)
  if (card && (text.match(/^BEGIN:VCARD/gim) || []).length > 1) throw Error('Import one business card at a time.')
  if (card) source = 'vCard'
  const { found, suggest } = collector(source)
  text = text.trim()
  if (text.startsWith('{') || text.startsWith('[')) {
    let data
    try { data = JSON.parse(text) } catch { throw Error('Invalid JSON. Copy one complete profile object or use plain text.') }
    readStructured(data, suggest)
  } else if (/<(?:meta|html|title|script)\b/i.test(text)) {
    readMetadata(text, suggest)
  } else {
    readLines(text, suggest, card)
  }
  return compareProfile(found, current)
}
