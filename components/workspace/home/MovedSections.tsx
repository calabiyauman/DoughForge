'use client'

import { useEffect } from 'react'
import { movedSection } from '@/lib/workspace/navigation'

// Sends older links such as /workspace#catalog to the page that section lives on now.
export function MovedSections() {
  useEffect(() => {
    function follow() {
      const page = movedSection(window.location.hash)
      if (page) window.location.replace(page)
    }
    follow()
    window.addEventListener('hashchange', follow)
    return () => window.removeEventListener('hashchange', follow)
  }, [])
  return null
}
