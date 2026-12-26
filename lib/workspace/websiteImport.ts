import { WorkspaceValidationError } from '@/lib/workspace/errors'
import type { WebsiteImportPreview, WebsiteMenuCue } from '@/lib/workspace/types'

const MAX_HTML_BYTES = 512_000
const PRIVATE_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '0.0.0.0'])

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
}

function stripTags(value: string): string {
  return decodeEntities(value.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
}

function firstMatch(html: string, pattern: RegExp): string {
  const match = html.match(pattern)
  return match?.[1] ? stripTags(match[1]) : ''
}

function unique(values: string[], limit: number): string[] {
  const seen = new Set<string>()
  const next: string[] = []
  for (const value of values) {
    const trimmed = value.trim()
    if (!trimmed) continue
    const key = trimmed.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    next.push(trimmed)
    if (next.length >= limit) break
  }
  return next
}

export function isPrivateHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/\.$/, '')
  if (!host || PRIVATE_HOSTS.has(host) || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.localhost')) {
    return true
  }
  if (host === 'metadata.google.internal') return true
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])]
    if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)) {
      return true
    }
  }
  return host.includes(':')
}

export function parsePublicWebsiteUrl(value: string): URL {
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    throw new WorkspaceValidationError(['url must be a public https address.'])
  }
  if (parsed.protocol !== 'https:') {
    throw new WorkspaceValidationError(['url must be a public https address.'])
  }
  if (parsed.username || parsed.password) {
    throw new WorkspaceValidationError(['url cannot include credentials.'])
  }
  if (isPrivateHostname(parsed.hostname)) {
    throw new WorkspaceValidationError(['url must be a public https address.'])
  }
  return parsed
}

export function parseWebsiteHtml(html: string, sourceUrl = ''): WebsiteImportPreview {
  if (html.length > MAX_HTML_BYTES) {
    throw new WorkspaceValidationError(['Imported page HTML must be 512000 characters or fewer.'])
  }

  const name = firstMatch(html, /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)
    || firstMatch(html, /<title[^>]*>([\s\S]*?)<\/title>/i)
    || firstMatch(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i)
  const intro = firstMatch(html, /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)
    || firstMatch(html, /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)

  const text = stripTags(html)
  const hoursNotes = unique(
    [...text.matchAll(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b[^.]{0,40}/gi)].map((match) => match[0]),
    7
  )
  const locations = unique(
    [...text.matchAll(/\b(?:in|at|from)\s+([A-Z][a-z]+(?:\s[A-Z][a-z]+)?),\s*([A-Z]{2})\b/g)].map((match) => `${match[1]}, ${match[2]}`),
    8
  ).map((entry) => {
    const [city, region] = entry.split(', ')
    return { name: city, city, region }
  })

  const menuCues: WebsiteMenuCue[] = []
  const headingPattern = /<h[23][^>]*>([\s\S]*?)<\/h[23]>/gi
  let headingMatch: RegExpExecArray | null
  while ((headingMatch = headingPattern.exec(html)) && menuCues.length < 12) {
    const heading = stripTags(headingMatch[1] ?? '')
    if (!heading || heading.length > 80) continue
    const window = stripTags(html.slice(headingMatch.index, headingMatch.index + 280))
    const priceMatch = window.match(/\$(\d+(?:\.\d{2})?)/)
    menuCues.push({
      name: heading,
      priceCents: priceMatch ? Math.round(Number(priceMatch[1]) * 100) : null,
      description: window.slice(0, 160),
    })
  }

  const photoUrls = unique(
    [
      ...[...html.matchAll(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/gi)].map((match) => match[1] ?? ''),
      ...[...html.matchAll(/<img[^>]+src=["'](https:[^"']+)["']/gi)].map((match) => match[1] ?? ''),
    ].filter((url) => url.startsWith('https://')),
    8
  )

  const notes = [
    'Import reads public page text only. It does not change the other website or its hosting.',
    'Review extracted names, hours, locations, and menu cues before saving them to this bakery.',
  ]
  if (!name) notes.push('No bakery name was found on the page.')
  if (menuCues.length === 0) notes.push('No menu headings were found on the page.')

  return {
    sourceUrl,
    name,
    intro,
    hoursNotes,
    locations,
    menuCues,
    photoUrls,
    notes,
  }
}

export async function fetchPublicWebsiteHtml(url: string): Promise<{ html: string; sourceUrl: string }> {
  const parsed = parsePublicWebsiteUrl(url)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 8000)
  try {
    const response = await fetch(parsed.toString(), {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: { Accept: 'text/html,application/xhtml+xml', 'User-Agent': 'DoughForgeWebsiteImport/1.0' },
    })
    const finalUrl = parsePublicWebsiteUrl(response.url || parsed.toString())
    if (!response.ok) {
      throw new WorkspaceValidationError(['The public page could not be read.'])
    }
    const html = await response.text()
    if (html.length > MAX_HTML_BYTES) {
      throw new WorkspaceValidationError(['Imported page HTML must be 512000 characters or fewer.'])
    }
    return { html, sourceUrl: finalUrl.toString() }
  } catch (error) {
    if (error instanceof WorkspaceValidationError) throw error
    throw new WorkspaceValidationError(['The public page could not be read.'])
  } finally {
    clearTimeout(timer)
  }
}
