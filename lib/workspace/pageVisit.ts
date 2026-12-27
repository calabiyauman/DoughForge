import type { AnalyticsVisit, VisitDevice } from './types'

const BOT = /(?<!cu)bot\b|bot[/;_-]|crawl|spider|slurp|scrape|headless|lighthouse|pagespeed|pingdom|uptime|monitor|preview|facebookexternalhit|whatsapp|embedly|curl|wget|python|axios|okhttp|go-http|java\/|node-fetch|undici|postman/i

// Every ordinary browser names itself. Nothing here is stored except the kind of device.
export function isBot(userAgent: string | null): boolean {
  return !userAgent?.trim() || BOT.test(userAgent)
}

function deviceFrom(userAgent: string | null): VisitDevice {
  if (!userAgent) return 'unknown'
  if (/ipad|tablet|kindle|silk/i.test(userAgent) || (/android/i.test(userAgent) && !/mobile/i.test(userAgent))) return 'tablet'
  return /mobi|iphone|ipod|android/i.test(userAgent) ? 'phone' : 'desktop'
}

// The browser sends only a website name. Anything else it could send is refused here.
function referrerFrom(value: unknown, ownHost: string): string {
  if (typeof value !== 'string' || !value.trim()) return 'direct'
  const host = value.trim().toLowerCase()
  const site = (name: string) => name.toLowerCase().replace(/:\d+$/, '').replace(/^www\./, '')
  if (site(host) === site(ownHost)) return 'internal'
  return /^(?=.{4,100}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(host) ? site(host) : 'other'
}

// Short campaign labels only. "@" isn't allowed, so an email address can't be saved.
function tag(value: unknown): string | undefined {
  const label = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return /^[a-z0-9][a-z0-9 ._+|-]{0,59}$/.test(label) ? label : undefined
}

export function visitFrom(value: unknown, request: Request): AnalyticsVisit {
  const sent = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  const source = tag(sent.source)
  const medium = tag(sent.medium)
  const campaign = tag(sent.campaign)
  return {
    referrer: referrerFrom(sent.referrer, request.headers.get('host') ?? new URL(request.url).host),
    device: deviceFrom(request.headers.get('user-agent')),
    ...(source && { source }), ...(medium && { medium }), ...(campaign && { campaign }),
  }
}
