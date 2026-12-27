// A small reader for web pages we don't trust. It walks the text once, runs nothing, loads
// nothing, and gives up on a tag rather than searching again, so a hostile page can't slow it down.

export interface PageContent {
  title: string
  // By lower-case name or property.
  meta: Map<string, string>
  // The raw text of each structured-data block.
  data: string[]
  links: Array<{ href: string; text: string }>
  addresses: string[]
  lines: string[]
}

const MAX_LINKS = 600
const MAX_LINES = 4000
const MAX_VALUE = 4000
const RAW_TEXT = new Set(['script', 'style', 'textarea', 'title', 'iframe', 'noembed', 'xmp', 'template'])
const INLINE = new Set(['a', 'abbr', 'b', 'bdi', 'bdo', 'cite', 'code', 'data', 'em', 'font', 'i', 'img', 'label', 'mark', 'q', 's', 'small', 'span', 'strong', 'sub', 'sup', 'svg', 'td', 'th', 'time', 'u', 'wbr'])
const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”',
  hellip: '…', middot: '·', bull: '•', copy: '©', reg: '®', trade: '™', eacute: 'é', egrave: 'è', ecirc: 'ê', agrave: 'à', ccedil: 'ç', ouml: 'ö', uuml: 'ü', auml: 'ä', ntilde: 'ñ',
}

export function decodeEntities(text: string): string {
  return text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]{2,8}));/gi, (whole, decimal?: string, hex?: string, name?: string) => {
    if (name) return ENTITIES[name] ?? ENTITIES[name.toLowerCase()] ?? whole
    const code = decimal ? Number(decimal) : parseInt(hex ?? '', 16)
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : ''
  })
}

const isSpace = (character: string) => character === ' ' || character === '\n' || character === '\t' || character === '\r' || character === '\f'

// Reads attributes from `at` to the end of the tag. A quote that never closes ends the page.
function readAttributes(html: string, at: number): { attributes: Map<string, string>; end: number } {
  const attributes = new Map<string, string>()
  let position = at
  const skipSpace = () => { while (position < html.length && isSpace(html[position])) position++ }
  while (position < html.length) {
    while (position < html.length && (isSpace(html[position]) || html[position] === '/')) position++
    if (html[position] === '>') return { attributes, end: position + 1 }
    const start = position
    // Always takes one character, so a stray "=" can't stall the loop.
    do position++
    while (position < html.length && !isSpace(html[position]) && !'=>/'.includes(html[position]))
    const name = html.slice(start, Math.min(position, start + 60)).toLowerCase()
    skipSpace()
    let value = ''
    if (html[position] === '=') {
      position++
      skipSpace()
      const quote = html[position]
      const from = quote === '"' || quote === "'" ? position + 1 : position
      if (from > position) {
        const close = html.indexOf(quote, from)
        if (close < 0) return { attributes, end: html.length }
        position = close + 1
        value = html.slice(from, Math.min(close, from + MAX_VALUE))
      } else {
        while (position < html.length && !isSpace(html[position]) && html[position] !== '>') position++
        value = html.slice(from, Math.min(position, from + MAX_VALUE))
      }
    }
    if (attributes.size < 40 && !attributes.has(name)) attributes.set(name, decodeEntities(value))
  }
  return { attributes, end: html.length }
}

export function readHtml(html: string): PageContent {
  const page: PageContent = { title: '', meta: new Map(), data: [], links: [], addresses: [], lines: [] }
  const pieces: string[] = []
  const textFrom = (start: number) => decodeEntities(pieces.slice(start).join('')).replace(/\s+/g, ' ').trim().slice(0, MAX_VALUE)
  let link: { href: string; label: string; start: number } | null = null
  let address = -1
  const closeLink = () => {
    if (link && page.links.length < MAX_LINKS) page.links.push({ href: link.href, text: textFrom(link.start) || link.label })
    link = null
  }

  let position = 0
  while (position < html.length) {
    const open = html.indexOf('<', position)
    pieces.push(html.slice(position, open < 0 ? undefined : open).replace(/\s+/g, ' '))
    if (open < 0) break
    if (html.startsWith('<!--', open)) {
      const close = html.indexOf('-->', open + 4)
      if (close < 0) break
      position = close + 3
      continue
    }
    const closing = html[open + 1] === '/'
    const nameStart = open + (closing ? 2 : 1)
    const name = /^[a-z][a-z0-9-]*/i.exec(html.slice(nameStart, nameStart + 40))?.[0].toLowerCase()
    if (!name) {
      // "<" in ordinary text, or a declaration we don't need.
      const end = html[open + 1] === '!' || html[open + 1] === '?' ? html.indexOf('>', open) : open
      if (end < 0) break
      position = end + 1
      continue
    }
    const { attributes, end } = readAttributes(html, nameStart + name.length)
    position = end
    if (!INLINE.has(name)) pieces.push('\n')
    else if (name === 'td' || name === 'th') pieces.push(' ')

    if (closing) {
      if (name === 'a') closeLink()
      if (name === 'address' && address >= 0) {
        page.addresses.push(textFrom(address))
        address = -1
      }
      continue
    }
    if (RAW_TEXT.has(name)) {
      const finish = new RegExp(`</${name}`, 'gi')
      finish.lastIndex = position
      const close = finish.exec(html)?.index ?? html.length
      if (name === 'title' && !page.title) page.title = decodeEntities(html.slice(position, Math.min(close, position + 300))).replace(/\s+/g, ' ').trim()
      if (name === 'script' && /^application\/ld\+json/i.test(attributes.get('type')?.trim() ?? '') && page.data.length < 20) page.data.push(html.slice(position, close))
      position = close
      continue
    }
    if (name === 'meta') {
      const key = (attributes.get('property') || attributes.get('name') || '').toLowerCase()
      const content = attributes.get('content')
      if (key && content && !page.meta.has(key) && page.meta.size < 200) page.meta.set(key, content)
    } else if (name === 'a') {
      closeLink()
      const href = attributes.get('href')?.trim()
      if (href) link = { href, label: attributes.get('aria-label') ?? '', start: pieces.length }
    } else if (name === 'address' && address < 0 && page.addresses.length < 20) address = pieces.length
  }
  closeLink()
  page.lines = decodeEntities(pieces.join('')).split('\n').map(line => line.replace(/\s+/g, ' ').trim().slice(0, 400)).filter(Boolean).slice(0, MAX_LINES)
  return page
}
