// Follows RFC 9309: the group that names us, or else "*". The longest matching rule wins,
// and a tie goes to Allow.
const MAX_LINES = 5000

type Rule = { allow: boolean; path: string }
export type RobotsRules = Rule[]

export function parseRobots(text: string, product: string): RobotsRules {
  const named: Rule[] = []
  const everyone: Rule[] = []
  let foundName = false
  let targets: Rule[][] = []
  let readingAgents = false
  for (const line of text.split(/\r\n|\r|\n/, MAX_LINES)) {
    const [field, ...rest] = line.split('#', 1)[0].split(':')
    const value = rest.join(':').trim()
    switch (field.trim().toLowerCase()) {
      case 'user-agent': {
        if (!readingAgents) targets = []
        readingAgents = true
        const agent = value.split('/')[0].trim().toLowerCase()
        if (agent === product.toLowerCase()) {
          foundName = true
          targets.push(named)
        } else if (agent === '*') targets.push(everyone)
        break
      }
      case 'allow':
      case 'disallow':
        readingAgents = false
        // An empty rule matches nothing.
        if (value) for (const rules of targets) rules.push({ allow: field.trim().toLowerCase() === 'allow', path: value.slice(0, 500) })
        break
      default:
    }
  }
  return foundName ? named : everyone
}

// Upper-cases escapes and escapes what isn't, so /caf%c3%a9 and /café compare equal.
function normalize(path: string): string {
  return path.replace(/%[\da-f]{2}/gi, escape => escape.toUpperCase()).replace(/[^\x21-\x7e]+/g, text => encodeURIComponent(text.replace(/[\ud800-\udfff]/g, '')))
}

// Each part between "*" is looked for once, in order, so a rule full of "*" costs nothing extra.
function matches(rule: string, path: string): boolean {
  const toEnd = rule.endsWith('$')
  const [start, ...parts] = (toEnd ? rule.slice(0, -1) : rule).split('*')
  if (!path.startsWith(start)) return false
  let position = start.length
  if (!parts.length) return !toEnd || position === path.length
  const last = toEnd ? parts.pop() ?? '' : ''
  for (const part of parts) {
    const found = path.indexOf(part, position)
    if (found < 0) return false
    position = found + part.length
  }
  return !toEnd || (path.endsWith(last) && path.length - last.length >= position)
}

export function robotsAllow(rules: RobotsRules, url: URL): boolean {
  const path = normalize(url.pathname + url.search)
  let best: Rule | undefined
  for (const rule of rules) {
    if (!matches(normalize(rule.path), path)) continue
    if (!best || rule.path.length > best.path.length || (rule.path.length === best.path.length && rule.allow)) best = rule
  }
  return best?.allow ?? true
}
