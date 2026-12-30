'use client'

import { useEffect } from 'react'
import { isUtmEntryPage, rememberUtm } from '@/lib/earlyAccess/utm'
import { skipsPageViews, visitDetails } from '@/lib/workspace/pageView'
import type { AnalyticsSurface } from '@/lib/workspace/types'

const recordedPageViews = new Set<string>()

export function FirstPartyAnalyticsBeacon({
  path,
  surface,
  slug,
}: {
  path: string
  surface: AnalyticsSurface
  slug?: string
}) {
  useEffect(() => {
    const currentPath = window.location.pathname || path
    // For the early access form, even when this browser's page views aren't counted.
    if (!slug && isUtmEntryPage(path)) rememberUtm()
    const key = `${surface}:${currentPath}:${slug || ''}`
    if (recordedPageViews.has(key)) return
    // After the first page, a visitor moving around the app is already on DoughForge.
    const arriving = recordedPageViews.size === 0
    recordedPageViews.add(key)
    if (skipsPageViews()) return
    const body = JSON.stringify({
      name: 'page_view',
      path: currentPath,
      surface,
      slug: slug || undefined,
      visit: arriving ? visitDetails(document.referrer, window.location.search) : { referrer: window.location.host },
    })
    void fetch('/api/analytics/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // Our own public pages are counted without anyone's session.
      ...(surface === 'doughforge' && { credentials: 'omit' }),
      body,
    }).catch(() => undefined)
  }, [path, surface, slug])

  return null
}
