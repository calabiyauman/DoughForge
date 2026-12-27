import { decodeEntities } from '@/lib/business-settings/html'

const MAX_HTML = 2_000_000
const MAX_TEXT = 50_000

// Characters that hide text or reverse its order, such as making "exe.pdf" out of "fdp.exe".
const HIDDEN = /[\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g

// One line for names, addresses, subjects and file names.
export function cleanLine(value: unknown, max = 500): string {
  return typeof value === 'string' ? value.slice(0, max * 2).replace(HIDDEN, '').replace(/[\p{Cc}\u2028\u2029\s]+/gu, ' ').trim().slice(0, max) : ''
}

export function cleanBody(value: string): { text: string; shortened: boolean } {
  // Trimmed line by line: one pattern for spaces before a line break gets very slow on long runs of spaces.
  const text = value.slice(0, MAX_TEXT * 2).replace(/\r\n?|\u2028|\u2029/g, '\n').replace(HIDDEN, '').replace(/[^\P{Cc}\n\t]/gu, '')
    .split('\n').map((line) => line.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim()
  return { text: text.slice(0, MAX_TEXT), shortened: value.length > MAX_TEXT * 2 || text.length > MAX_TEXT }
}

const SKIPPED = new Set(['script', 'style', 'title', 'template', 'iframe', 'noembed', 'xmp'])
const LINES = new Set([
  'address', 'article', 'blockquote', 'br', 'center', 'dd', 'div', 'dl', 'dt', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'header', 'hr', 'main', 'ol', 'option', 'p', 'pre', 'section', 'table', 'tr', 'ul',
])
const ATTRIBUTE = /([^\s"'=<>/]+)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g

function attribute(tag: string, wanted: string): string {
  for (const [, name, double, single, bare] of tag.matchAll(ATTRIBUTE)) {
    if (name.toLowerCase() === wanted) return decodeEntities(double ?? single ?? bare ?? '').trim()
  }
  return ''
}

// The ">" that ends a tag. One inside a quoted value doesn't count.
function tagEnd(html: string, from: number): number {
  let quote = ''
  for (let at = from; at < html.length; at++) {
    const character = html[at]
    if (quote) {
      if (character === quote) quote = ''
    } else if (character === '>') return at
    else if (character === '"' || character === "'") quote = character
  }
  return -1
}

function webAddress(href: string): string {
  if (!URL.canParse(href)) return ''
  const url = new URL(href)
  return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : url.protocol === 'mailto:' ? cleanLine(url.pathname) : ''
}

// Turns a stranger's HTML into text. It reads the page once from start to end and never
// loads or runs anything. Each link is followed by where it really goes.
export function htmlToText(source: string): { text: string; shortened: boolean } {
  const html = source.slice(0, MAX_HTML)
  const pieces: string[] = []
  let link: { address: string; start: number } | null = null
  const closeLink = () => {
    if (!link) return
    const label = pieces.slice(link.start).join('').trim()
    if (link.address && label !== link.address && `${label}/` !== link.address) pieces.push(` <${link.address}>`)
    link = null
  }

  let position = 0
  while (position < html.length) {
    const open = html.indexOf('<', position)
    pieces.push(decodeEntities(html.slice(position, open < 0 ? undefined : open).replace(/\s+/g, ' ')))
    if (open < 0) break
    if (html.startsWith('<!--', open)) {
      const close = html.indexOf('-->', open + 4)
      if (close < 0) break
      position = close + 3
      continue
    }
    const [, slash, tagName] = /^<(\/?)([a-z][a-z0-9:-]*|[!?])/i.exec(html.slice(open, open + 40)) ?? []
    if (!tagName) {
      pieces.push('<')
      position = open + 1
      continue
    }
    const end = tagEnd(html, open + 1)
    if (end < 0) break
    const name = tagName.toLowerCase()
    const attributes = html.slice(open + 1 + slash.length + tagName.length, end)
    position = end + 1

    if (!slash && SKIPPED.has(name)) {
      const finish = new RegExp(`</${name}`, 'gi')
      finish.lastIndex = position
      position = finish.exec(html)?.index ?? html.length
    } else if (name === 'a') {
      closeLink()
      if (!slash) link = { address: webAddress(attribute(attributes, 'href')), start: pieces.length }
    } else if (name === 'img') {
      const label = cleanLine(attribute(attributes, 'alt'), 200)
      if (label) pieces.push(` [Image: ${label}] `)
    } else if (name === 'td' || name === 'th') pieces.push(' ')
    else if (name === 'li') pieces.push(slash ? '' : '\n- ')
    else if (LINES.has(name)) pieces.push(name === 'p' ? '\n\n' : '\n')
  }
  closeLink()
  const result = cleanBody(pieces.join('').replace(/\n +/g, '\n').replace(/ {2,}/g, ' '))
  return { ...result, shortened: result.shortened || source.length > MAX_HTML }
}
