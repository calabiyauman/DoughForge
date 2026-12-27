// Safe for the browser: no server imports here.

export type TextPart = { text: string; href?: string }

// Splits text into plain parts and web links. A link's text is always the address it opens,
// so the words around it can't disguise where it goes.
export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = []
  let done = 0
  for (const match of text.matchAll(/https?:\/\/[^\s<>"]+/gi)) {
    let found = match[0].replace(/[.,;:!?'*]+$/, '')
    if (found.endsWith(')') && !found.includes('(')) found = found.slice(0, -1)
    let url: URL
    try {
      url = new URL(found)
    } catch {
      continue
    }
    // "https://bank.com@other.site" opens other.site, so it stays as plain text.
    if (url.username || url.password) continue
    parts.push({ text: text.slice(done, match.index) }, { text: url.href, href: url.href })
    done = match.index + found.length
  }
  parts.push({ text: text.slice(done) })
  return parts.filter((part) => part.text)
}
