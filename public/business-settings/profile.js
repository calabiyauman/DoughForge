// Shared by the workspace editor and the checks before anything is saved.
export const fields = {
  name: ['Business name', 120],
  category: ['Business type', 100, 'Cottage bakery'],
  about: ['About the business', 700, 'What makes your bakery special?'],
  contact: ['Contact name', 100],
  email: ['Business email', 254, 'orders@example.com'],
  phone: ['Business phone', 36],
  address: ['Public business address', 240, 'Optional · omit private home addresses'],
  hours: ['Business hours', 500, 'Tue–Fri 8 am–4 pm, Sat 9 am–1 pm'],
  services: ['Services & specialties', 350, 'Wedding cakes, catering, delivery'],
  notice: ['Order notice', 100, '48 hours'],
  orderUrl: ['Order link', 500],
  ordering: ['Ordering instructions', 500, 'How to order, minimums and pickup details'],
  website: ['Website', 500],
  facebook: ['Facebook', 500],
  google: ['Google Business Profile', 500],
  instagram: ['Instagram', 500],
  tiktok: ['TikTok', 500],
  pinterest: ['Pinterest', 500],
  youtube: ['YouTube', 500],
  otherUrl: ['Other link', 500, 'Menu, Linktree or marketplace'],
}

export const pasteSources = ['Website / other', 'Facebook', 'Google Business Profile', 'Instagram', 'TikTok', 'Pinterest', 'YouTube', 'vCard']
export const sources = [...pasteSources, 'Bakery website', 'Square', 'Sample import']
const domains = {
  facebook: ['facebook.com', 'fb.com', 'fb.me'],
  google: ['google.com', 'maps.app.goo.gl', 'g.page', 'goo.gl'],
  instagram: ['instagram.com'],
  tiktok: ['tiktok.com'],
  pinterest: ['pinterest.com', 'pin.it'],
  youtube: ['youtube.com', 'youtu.be'],
}
export const linkFields = ['website', 'orderUrl', 'otherUrl', ...Object.keys(domains)]
export const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key)
export const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value)

export function platform(host) {
  return Object.keys(domains).find(key => domains[key].some(domain => host === domain || host.endsWith(`.${domain}`)))
}

function publicLink(key, input) {
  const handle = input.match(/^@([a-z0-9_.-]{1,64})$/i)
  if (handle && own(domains, key) && key !== 'google') {
    const prefix = key === 'tiktok' || key === 'youtube' ? '@' : ''
    input = `${domains[key][0]}/${prefix}${handle[1]}`
  }
  if (/[\s\\<>"]/.test(input) || /^(?!https:\/\/)[a-z][a-z\d+.-]*:/i.test(input)) return ''
  try {
    const url = new URL(/^https:\/\//i.test(input) ? input : `https://${input}`)
    const host = url.hostname
    if (url.username || url.password || url.port || !/^(?:[a-z0-9-]+\.)+[a-z]{2,63}$/.test(host)
      || /\.(?:local|internal|localhost|lan|home|invalid)$/.test(host)) return ''
    if (own(domains, key) && (platform(host) !== key || url.pathname === '/' && !url.search)) return ''
    // Never keep tracking, credentials, fragments or arbitrary query strings.
    const params = url.searchParams
    const safe = new URL(url.origin + url.pathname)
    const provider = platform(host)
    if (provider === 'facebook' && url.pathname === '/profile.php' && /^\d+$/.test(params.get('id') || '')) {
      safe.searchParams.set('id', params.get('id'))
    }
    if (provider === 'google' && /^\d+$/.test(params.get('cid') || '')) {
      safe.searchParams.set('cid', params.get('cid'))
    }
    if (own(domains, key) && safe.pathname === '/' && !safe.search) return ''
    return safe.href
  } catch {
    return ''
  }
}

export function normalizeField(key, raw) {
  const [label, max] = fields[key]
  if (typeof raw !== 'string') throw Error(`Check ${label}.`)
  let text = raw.normalize('NFC').replace(/\r\n?/g, '\n').trim()
  if (!text) return ''
  if (/[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069<>]/.test(text) ||
      /\b(?:password|access[_ -]?token|api[_ -]?key|client[_ -]?secret)\s*[:=]|\bbearer\s+\S+|:\/\/[^/\s]+@/i.test(text)) {
    throw Error(`Use plain business details only for ${label}.`)
  }
  text = text.replace(max > 300 ? /[ \t]+/g : /\s+/g, ' ')
  if (linkFields.includes(key)) {
    text = publicLink(key, text)
    if (!text) throw Error(`Use a public HTTPS ${label} link without credentials.`)
  } else if (key === 'email') {
    if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(text)) throw Error('Check the business email.')
    text = text.toLowerCase()
  } else if (key === 'phone') {
    text = text.replace(/[–—]/g, '-')
    const digits = text.replace(/\D/g, '')
    if (!/^\+?[\d\s().-]+$/.test(text) || digits.length < 7 || digits.length > 15) throw Error('Check the business phone number.')
    text = (text.startsWith('+') ? '+' : '') + digits
  }
  if (text.length > max) throw Error(`${label} must be ${max} characters or less.`)
  return text
}

/** @returns {{values: Record<string, string>, sources: Record<string, string>}} */
export function validateProfile(input) {
  if (!isObject(input) || !isObject(input.values) || !isObject(input.sources)
    || Object.keys(input).some(k => !['values', 'sources'].includes(k))
    || [...Object.keys(input.values), ...Object.keys(input.sources)].some(k => !own(fields, k))) {
    throw Error('Send only business profile fields.')
  }
  const values = {}
  const attribution = {}
  for (const key of Object.keys(fields)) {
    const value = normalizeField(key, own(input.values, key) ? input.values[key] : '')
    if (value) values[key] = value
    if (own(input.sources, key)) {
      if (!value || !sources.includes(input.sources[key])) throw Error('Check the import source.')
      attribution[key] = input.sources[key]
    }
  }
  if (!values.name) throw Error('Enter your business name.')
  return { values, sources: attribution }
}
