'use client'

import { useEffect, useState } from 'react'

// Reads the token after the "#". Undefined until the page has loaded, then null if there isn't one.
// Also runs when someone opens another link in this tab, which doesn't reload the page.
export function useLinkToken(): string | null | undefined {
  const [token, setToken] = useState<string | null>()
  useEffect(() => {
    const read = () => setToken(new URLSearchParams(window.location.hash.slice(1)).get('token') || null)
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])
  return token
}
