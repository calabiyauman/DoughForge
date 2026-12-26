'use client'

import { useEffect } from 'react'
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
    const key = `${surface}:${currentPath}:${slug || ''}`
    if (recordedPageViews.has(key)) return
    recordedPageViews.add(key)
    const body = JSON.stringify({
      name: 'page_view',
      path: currentPath,
      surface,
      slug: slug || undefined,
    })
    void fetch('/api/analytics/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
    }).catch(() => undefined)
  }, [path, surface, slug])

  return null
}
