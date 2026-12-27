import { WorkspaceError } from '@/lib/workspace/errors'
import { readStructured } from '@/public/business-settings/import.js'
import { fields, own, platform } from '@/public/business-settings/profile.js'
import { readHtml, type PageContent } from './html'
import { listing, type ImportChoice } from './listing'
import { PRODUCT, readPublicUrl, type Network } from './publicFetch'
import { FetchError, publicUrl } from './publicUrl'
import { parseRobots, robotsAllow, type RobotsRules } from './robots'

const SOURCE = 'Bakery website'
const MAX_REDIRECTS = 4
const MAX_EXTRA_PAGES = 4
// Leaves room inside the route's 60 seconds.
const TIME_LIMIT = 25_000
// The Bakery site routes have 10 seconds.
const PAGE_TIME_LIMIT = 8_000

// Never opened, only kept as links. Their terms restrict automated reading.
const OTHER_PLATFORMS = ['x.com', 'twitter.com', 'threads.net', 'threads.com', 'linkedin.com', 'snapchat.com', 'yelp.com', 'nextdoor.com', 'reddit.com', 'tripadvisor.com', 'whatsapp.com', 'wa.me', 'messenger.com', 'instagr.am', 'doordash.com', 'ubereats.com', 'grubhub.com', 'etsy.com', 'amazon.com', 'youtube-nocookie.com']
const PLATFORM_NAMES: Record<string, string> = { facebook: 'Facebook', google: 'Google', instagram: 'Instagram', tiktok: 'TikTok', pinterest: 'Pinterest', youtube: 'YouTube' }

const isPlatform = (host: string) => !!platform(host) || OTHER_PLATFORMS.some(domain => host === domain || host.endsWith(`.${domain}`))
const siteOf = (url: URL) => url.hostname.replace(/^www\./, '')

export class WebsiteError extends WorkspaceError {
  constructor(code: 'website_address' | 'website_unreachable' | 'website_not_allowed', message: string) {
    super(422, code, message)
    this.name = 'WebsiteError'
  }
}

const unreachable = () => new WebsiteError('website_unreachable', 'We couldn’t read that website. Check the address and try again, or use “Other ways to import”.')
const notAllowed = () => new WebsiteError('website_not_allowed', 'That website asks automated readers to stay out, so we stopped. Use “Other ways to import” instead.')

export function parseWebsiteAddress(input: unknown): URL {
  const text = typeof input === 'string' ? input.trim() : ''
  try {
    if (!text || text.length > 500) throw new FetchError('address')
    return publicUrl(/^[a-z][a-z\d+.-]*:/i.test(text) && !/^[^/?#]*\.[^/?#]*:\d/.test(text) ? text : `https://${text}`)
  } catch {
    throw new WebsiteError('website_address', 'Enter your bakery’s public website address, such as www.yourbakery.com.')
  }
}

class PlatformRedirect extends Error {
  constructor(readonly url: URL) { super('This page belongs to another service.') }
}

export interface Page {
  url: URL
  html: string
}

// Reads pages one at a time. The robots file of every site is read before its pages.
function siteReader(network: Network, deadline: AbortSignal) {
  const robots = new Map<string, Promise<RobotsRules | null>>()

  async function follow(start: URL, expect: 'html' | 'text', check: (url: URL) => Promise<void>) {
    let url = start
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (isPlatform(url.hostname)) throw new PlatformRedirect(url)
      await check(url)
      const reply = await readPublicUrl(network, url, expect, deadline)
      if (reply.kind !== 'redirect') return { url, reply }
      url = publicUrl(reply.to, url)
    }
    throw new FetchError('unreachable')
  }

  // Null means stay out: the site is having trouble, so we can't tell what it allows.
  async function readRobots(origin: string): Promise<RobotsRules | null> {
    try {
      const { reply } = await follow(new URL('/robots.txt', origin), 'text', async () => undefined)
      switch (reply.kind) {
        case 'page': return parseRobots(reply.text, PRODUCT)
        case 'status': return reply.status >= 400 && reply.status < 500 && reply.status !== 429 ? [] : null
        default: {
          const exhaustive: never = reply
          return exhaustive
        }
      }
    } catch (error) {
      if (error instanceof FetchError || error instanceof PlatformRedirect) return null
      throw error
    }
  }

  async function read(start: URL, stayOn?: string): Promise<Page> {
    const { url, reply } = await follow(start, 'html', async next => {
      if (stayOn && siteOf(next) !== stayOn) throw new FetchError('unreachable')
      if (!robots.has(next.origin)) robots.set(next.origin, readRobots(next.origin))
      const rules = await robots.get(next.origin)
      if (!rules) throw new FetchError('unreachable')
      if (!robotsAllow(rules, next)) throw notAllowed()
    })
    if (reply.kind !== 'page') throw new FetchError('unreachable')
    return { url, html: reply.text }
  }
  return { read }
}

// ---- Choosing pages ----

const PAGE_KINDS = [/contact|get-?in-?touch/, /hours|opening-?times/, /locations?\b|visit|find-?us|directions/, /about|our-?story|who-?we-?are/]
const NOT_A_PAGE = /\.(?:pdf|jpe?g|png|gif|webp|svg|zip|docx?|xlsx?|mp4|ics|xml|json)$/i

function resolve(href: string, page: URL): URL | null {
  try { return publicUrl(href, page) } catch { return null }
}

export function pagesToRead(home: URL, { links }: PageContent): URL[] {
  const chosen = new Map<string, URL>()
  const site = siteOf(home)
  const candidates = links.flatMap(({ href, text }) => {
    if (href.startsWith('#')) return []
    const url = resolve(href, home)
    if (!url || siteOf(url) !== site || NOT_A_PAGE.test(url.pathname) || url.pathname === home.pathname) return []
    return [{ url, words: `${url.pathname} ${text.slice(0, 60)}`.toLowerCase() }]
  })
  // One page of each kind first, then any others.
  for (const once of [true, false]) {
    for (const kind of PAGE_KINDS) {
      for (const { url, words } of candidates) {
        if (chosen.size >= MAX_EXTRA_PAGES) break
        const key = url.pathname.replace(/\/$/, '')
        if (chosen.has(key) || !kind.test(words)) continue
        chosen.set(key, url)
        if (once) break
      }
    }
  }
  return [...chosen.values()]
}

// ---- Finding details ----

const FACEBOOK_PAGES = /^\/(?!(?:sharer|share|dialog|plugins|tr|hashtag|events|groups|photo|photos|watch|login|policies|help|privacy|reel|story\.php|home\.php)(?:[/.]|$))/i
const TEMPLATE_ACCOUNTS = /^\/@?(?:wix|squarespace|shopify|wordpress|wordpressdotcom|godaddy|weebly)\/?$/i

// Links to a profile, not share buttons, single posts or legal pages.
function isProfileLink(url: URL): boolean {
  const { pathname } = url
  if (TEMPLATE_ACCOUNTS.test(pathname)) return false
  switch (platform(url.hostname)) {
    case 'facebook': return pathname.length > 1 && FACEBOOK_PAGES.test(pathname)
    case 'instagram': return /^\/[\w.]+\/?$/.test(pathname) && !/^\/(?:p|reel|reels|explore|stories|accounts|share|tv)\/?$/.test(pathname)
    case 'tiktok': return /^\/@[\w.]+\/?$/.test(pathname)
    case 'pinterest': return /^\/[\w-]+\/?$/.test(pathname) && !/^\/(?:pin|search|ideas)\/?$/.test(pathname)
    case 'youtube': return /^\/(?:@|channel\/|c\/|user\/)[\w.%-]+\/?$/.test(pathname)
    case 'google': return url.hostname === 'maps.app.goo.gl' || url.hostname === 'g.page' || /^\/maps\/(?:place\/)?./.test(pathname) && !/^\/maps\/(?:search|dir|embed|api|d)\b/.test(pathname) || /^\d+$/.test(url.searchParams.get('cid') ?? '')
    default: return false
  }
}

const ORDER_WORDS = /^(?:order|order (?:now|online|here|today|cakes?|bread|cookies|ahead|pickup)|place an? order|start an? order|pre-?order(?: now| here| online)?|shop online|order form)$/i
const PHONE = /(?:\+?1[ .-]?)?(?:\(\d{3}\) ?|\b\d{3}[ .-])\d{3}[ .-]\d{4}\b/
const EMAIL = /[\w.+-]{1,60}@[\w-]{1,60}(?:\.[\w-]{1,30}){1,3}/
const STREET = /\b\d{1,6} [^\n]{3,90}?,? [A-Z][A-Za-z .'-]{1,40},? [A-Z]{2},? \d{5}(?:-\d{4})?\b/
// What website builders put on a page before the owner fills it in.
const PLACEHOLDER = /@(?:mysite|example|domain|yourdomain|email)\.com$|^\D*1?\D*123\D*456\D*7890$|\b500 Terry (?:A )?Franc/i
const MAX_TEXT_LINES = 800
const DAY_WORDS = /^(?:(?:hours|open):? )?(?:mon|tue|wed|thu|fri|sat|sun)(?:day|s|sday|nesday|rs|rsday|urday)?s?\b|^(?:daily|every ?day)\b/i

// Lines about opening hours. Some layouts put the day on one line and the time on the next.
function hoursLines(lines: string[]): string {
  const found: string[] = []
  for (let index = 0; index < lines.length && found.length < 21; index++) {
    let line = lines[index]
    if (line.length > 120 || !DAY_WORDS.test(line)) continue
    if (!/\d|closed/i.test(line) && /^(?:\d{1,2}[^a-z]|\d{1,2} ?[ap]\.?m|closed)/i.test(lines[index + 1] ?? '')) line += ` ${lines[++index].slice(0, 120)}`
    // A date such as "Saturday March 4" isn't opening hours.
    if (/closed|\d ?(?:[ap]\.?m|[-–—:]|to )/i.test(line) && !found.includes(line)) found.push(line)
  }
  return found.join('\n')
}

function businessName(page: PageContent): string {
  const title = page.meta.get('og:title') || page.title
  const parts = title.split(/\s+[|–—•·-]\s+/).map(part => part.trim())
  return page.meta.get('og:site_name') || page.meta.get('application-name')
    || (parts.find(part => part && !/^(?:home|homepage|welcome)$/i.test(part)) ?? '').replace(/^welcome to (?:the )?/i, '')
}

/** Best evidence first: what the site states for search engines, then its links, then its text. */
export function readWebsitePages(pages: Page[]): ImportChoice {
  const { add: keep, results } = listing(SOURCE)
  const add: typeof keep = (key, value, from) => { if (!PLACEHOLDER.test(value.slice(0, 300).trim())) keep(key, value, from) }
  const [home] = pages
  const site = siteOf(home.url)
  const read = pages.map(({ url, html }) => ({ url, from: url.pathname === home.url.pathname ? 'home page' : decodePath(url.pathname), page: readHtml(html) }))
  add('website', home.url.origin + home.url.pathname, 'the address you entered')

  function addLink(href: string, base: URL, from: string) {
    const url = resolve(href, base)
    const key = url && platform(url.hostname)
    if (url && key && own(fields, key) && isProfileLink(url)) add(key as keyof typeof fields, url.href, from)
  }

  for (const { url, from, page } of read) {
    for (const block of page.data) {
      let data: unknown
      try { data = JSON.parse(block) } catch { continue }
      readStructured(data, (key, value) => {
        if (typeof value !== 'string' || !own(fields, key)) return
        // "sameAs" and "url" can point anywhere. Only profiles are kept.
        if (key === 'website') addLink(value, url, from)
        else add(key as keyof typeof fields, value, from)
      })
    }
  }
  for (const { url, from, page } of read) {
    for (const { href, text } of page.links) {
      const contact = /^(tel|mailto):([^?]*)/i.exec(href)
      if (contact) {
        let value = contact[2]
        try { value = decodeURIComponent(value) } catch { /* Use it as written. */ }
        add(contact[1].toLowerCase() === 'tel' ? 'phone' : 'email', value.split(',')[0], from)
      } else if (ORDER_WORDS.test(text)) {
        const target = resolve(href, url)
        if (target && !(target.pathname === url.pathname && siteOf(target) === site)) add('orderUrl', target.href, from)
      } else addLink(href, url, from)
    }
    for (const address of page.addresses) {
      const street = STREET.exec(address)?.[0]
      if (street) add('address', street, from)
    }
  }
  add('name', businessName(read[0].page), 'home page')
  add('about', read[0].page.meta.get('og:description') || read[0].page.meta.get('description') || '', 'home page')
  for (const { from, page } of read) {
    const hours = hoursLines(page.lines)
    if (hours) add('hours', hours, from)
    for (const line of page.lines.filter(text => text.length <= 200 && /\d{4}|@/.test(text)).slice(0, MAX_TEXT_LINES)) {
      for (const [key, pattern] of [['phone', PHONE], ['email', EMAIL], ['address', STREET]] as const) {
        const value = pattern.exec(line)?.[0]
        if (value) add(key, value, from)
      }
    }
  }
  return { name: site, found: results(), notes: [] }
}

function decodePath(path: string): string {
  try { return decodeURIComponent(path).slice(0, 80) } catch { return path.slice(0, 80) }
}

/** Reads the home page and up to four more pages on the same site. Nothing is saved. */
export async function importWebsite(network: Network, address: unknown, timeLimit = TIME_LIMIT): Promise<ImportChoice> {
  const start = parseWebsiteAddress(address)
  const deadline = AbortSignal.timeout(timeLimit)
  const { read } = siteReader(network, deadline)
  let home: Page
  try {
    home = await read(start)
  } catch (error) {
    if (error instanceof PlatformRedirect) return linkOnly(error.url)
    if (error instanceof FetchError) throw unreachable()
    throw error
  }
  const pages = [home]
  let skipped = 0
  for (const url of pagesToRead(home.url, readHtml(home.html))) {
    if (deadline.aborted) { skipped++; continue }
    try {
      pages.push(await read(url, siteOf(home.url)))
    } catch (error) {
      // One missing or private page doesn't spoil the rest.
      if (!(error instanceof FetchError || error instanceof WebsiteError || error instanceof PlatformRedirect)) throw error
      skipped++
    }
  }
  const result = readWebsitePages(pages)
  if (skipped) result.notes.push(`We couldn’t read ${skipped === 1 ? 'one page' : `${skipped} pages`} on your website, so some details may be missing.`)
  return result
}

/** Reads one page, with the same checks. For the Bakery site import, which has its own parser. */
export async function readWebsitePage(network: Network, address: URL, timeLimit = PAGE_TIME_LIMIT): Promise<Page> {
  try {
    return await siteReader(network, AbortSignal.timeout(timeLimit)).read(address)
  } catch (error) {
    if (error instanceof PlatformRedirect) throw new WebsiteError('website_not_allowed', 'That address leads to a service that doesn’t let us read pages automatically. Enter your own website, or paste the page’s HTML.')
    if (error instanceof WebsiteError) throw new WebsiteError('website_not_allowed', 'That website asks automated readers to stay out, so we stopped. Paste the page’s HTML instead.')
    if (error instanceof FetchError) throw new WebsiteError('website_unreachable', 'We couldn’t read that page. Check the address and try again, or paste the page’s HTML.')
    throw error
  }
}

function linkOnly(url: URL): ImportChoice {
  const key = platform(url.hostname)
  const { add, results } = listing(SOURCE)
  if (key && own(fields, key) && isProfileLink(url)) add(key as keyof typeof fields, url.href, 'the address you entered')
  const name = key ? PLATFORM_NAMES[key] : 'another service'
  return {
    name: url.hostname, found: results(),
    notes: [`That address leads to ${name}, which doesn’t let us read pages automatically. ${results().length ? 'We added the link only. ' : ''}For the details, enter your own website or use “Other ways to import”.`],
  }
}
