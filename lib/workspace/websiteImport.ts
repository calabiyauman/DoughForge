import { WorkspaceValidationError } from '@/lib/workspace/errors'
import { publicUrl } from '@/lib/business-settings/publicUrl'
import type { WebsiteImportPreview, WebsiteMenuCue } from '@/lib/workspace/types'

const MAX_HTML_BYTES = 512_000

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
}

// Everything from an opening to the next closing. It stops at the first opening with no closing,
// because searching again from every later one would let a hostile page tie up the server.
function blocks(html: string, open: RegExp, close: RegExp, limit = Infinity): Array<{ start: number; end: number; inner: string }> {
  const [opening, closing] = [new RegExp(open, 'gi'), new RegExp(close, 'gi')]
  const found: Array<{ start: number; end: number; inner: string }> = []
  while (found.length < limit) {
    const start = opening.exec(html)
    if (!start) break
    closing.lastIndex = opening.lastIndex
    const end = closing.exec(html)
    if (!end) break
    found.push({ start: start.index, end: closing.lastIndex, inner: html.slice(opening.lastIndex, end.index) })
    opening.lastIndex = closing.lastIndex
  }
  return found
}

function without(html: string, open: RegExp, close: RegExp): string {
  let position = 0
  const kept = blocks(html, open, close).map(({ start, end }) => {
    const piece = html.slice(position, start)
    position = end
    return piece
  })
  return [...kept, html.slice(position)].join(' ')
}

function stripTags(value: string): string {
  const text = without(without(value, /<script/, /<\/script>/), /<style/, /<\/style>/)
  // Nothing after the last ">" can be a tag.
  const end = text.lastIndexOf('>') + 1
  return decodeEntities(text.slice(0, end).replace(/<[^>]+>/g, ' ') + text.slice(end))
    .replace(/\s+/g, ' ')
    .trim()
}

function firstMatch(html: string, pattern: RegExp): string {
  const match = html.match(pattern)
  return match?.[1] ? stripTags(match[1]) : ''
}

function firstBlock(html: string, open: RegExp, close: RegExp): string {
  return stripTags(blocks(html, open, close, 1)[0]?.inner ?? '')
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

/** Reads one public page. The server's version is in lib/business-settings/server.ts. */
export type WebsitePageReader = (address: URL, who: { userId: string; bakeryId: string }) => Promise<{ html: string; sourceUrl: string }>

export function parsePublicWebsiteUrl(value: string): URL {
  try {
    if (/^\s*https:/i.test(value)) return publicUrl(value)
  } catch { /* The same message covers every kind of bad address. */ }
  throw new WorkspaceValidationError(['Enter a public web address that starts with https://.'])
}

export function parseWebsiteHtml(html: string, sourceUrl = ''): WebsiteImportPreview {
  if (html.length > MAX_HTML_BYTES) {
    throw new WorkspaceValidationError(['That page is too long to read here.'])
  }

  const name = firstMatch(html, /<meta[^<>]{1,2000}property=["']og:title["'][^<>]{1,2000}content=["']([^"']+)["']/i)
    || firstBlock(html, /<title[^<>]*>/, /<\/title>/)
    || firstBlock(html, /<h1[^<>]*>/, /<\/h1>/)
  const intro = firstMatch(html, /<meta[^<>]{1,2000}name=["']description["'][^<>]{1,2000}content=["']([^"']+)["']/i)
    || firstMatch(html, /<meta[^<>]{1,2000}property=["']og:description["'][^<>]{1,2000}content=["']([^"']+)["']/i)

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
  for (const { start, inner } of blocks(html, /<h[23][^<>]*>/, /<\/h[23]>/)) {
    if (menuCues.length >= 12) break
    const heading = stripTags(inner)
    if (!heading || heading.length > 80) continue
    const window = stripTags(html.slice(start, start + 280))
    const priceMatch = window.match(/\$(\d+(?:\.\d{2})?)/)
    menuCues.push({
      name: heading,
      priceCents: priceMatch ? Math.round(Number(priceMatch[1]) * 100) : null,
      description: window.slice(0, 160),
    })
  }

  const photoUrls = unique(
    [
      ...[...html.matchAll(/<meta[^<>]{1,2000}property=["']og:image["'][^<>]{1,2000}content=["']([^"']+)["']/gi)].map((match) => match[1] ?? ''),
      ...[...html.matchAll(/<img[^<>]+src=["'](https:[^"']+)["']/gi)].map((match) => match[1] ?? ''),
    ].filter((url) => url.startsWith('https://')),
    8
  )

  const notes = [
    'Check the name, hours, locations and menu items before you use them.',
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
