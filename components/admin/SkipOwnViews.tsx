'use client'

import { useEffect } from 'react'
import { SKIP_PAGE_VIEWS } from '@/lib/workspace/pageView'

// Public pages are counted without a sign-in, so the owner's browser has to say so itself.
export function SkipOwnViews() {
  useEffect(() => {
    try {
      window.localStorage.setItem(SKIP_PAGE_VIEWS, '1')
    } catch {
      // Storage is blocked. The owner's visits to public pages are then counted.
    }
  }, [])
  return null
}
