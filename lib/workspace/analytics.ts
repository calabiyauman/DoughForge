import { ANALYTICS_EVENT_NAMES, MARKETING_CONSENT_VALUES } from '@/lib/workspace/types'
import type {
  AnalyticsEvent,
  AnalyticsEventName,
  BakeryAnalyticsEventView,
  BakeryAnalyticsSummary,
  MarketingConsent,
} from '@/lib/workspace/types'

export const PUBLIC_ANALYTICS_ACK = { recorded: true } as const
export const ANALYTICS_RETENTION_DAYS = 90
export const MARKETING_CONSENT_STORAGE_KEY = 'doughforge.marketingConsent'
export const DEFAULT_MARKETING_CONSENT: MarketingConsent = 'denied'

export function emptyAnalyticsCounts(): Record<AnalyticsEventName, number> {
  return {
    page_view: 0,
    signup: 0,
    onboarding_complete: 0,
    campaign_draft_saved: 0,
    order_started: 0,
    order_completed: 0,
    early_access_requested: 0,
  }
}

export function isAnalyticsEventName(value: string): value is AnalyticsEventName {
  return (ANALYTICS_EVENT_NAMES as readonly string[]).includes(value)
}

export function toBakeryAnalyticsEventView(event: AnalyticsEvent): BakeryAnalyticsEventView {
  return {
    name: event.name,
    path: event.path,
    surface: event.surface,
    createdAt: event.createdAt,
  }
}

export function summarizeBakeryAnalytics(events: AnalyticsEvent[]): BakeryAnalyticsSummary {
  const counts = emptyAnalyticsCounts()
  for (const event of events) {
    counts[event.name] += 1
  }
  return {
    counts,
    recent: events.slice(0, 20).map(toBakeryAnalyticsEventView),
  }
}

export function analyticsRetentionCutoffIso(now = Date.now()): string {
  return new Date(now - ANALYTICS_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString()
}

export function analyticsEventIsRetained(createdAt: string, cutoffIso: string): boolean {
  return createdAt >= cutoffIso
}

export function isMarketingConsent(value: unknown): value is MarketingConsent {
  return typeof value === 'string' && (MARKETING_CONSENT_VALUES as readonly string[]).includes(value)
}

export function normalizeMarketingConsent(value: unknown): MarketingConsent {
  return value === 'granted' ? 'granted' : DEFAULT_MARKETING_CONSENT
}

export function marketingPixelsEnabled(consent: unknown = undefined): boolean {
  return normalizeMarketingConsent(consent) === 'granted'
}

export function publicPagesSetAdvertisingCookies(): boolean {
  return false
}
