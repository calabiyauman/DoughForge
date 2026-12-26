'use client'

import { useEffect, useState } from 'react'
import {
  DEFAULT_MARKETING_CONSENT,
  MARKETING_CONSENT_STORAGE_KEY,
  marketingPixelsEnabled,
  normalizeMarketingConsent,
  publicPagesSetAdvertisingCookies,
} from '@/lib/workspace/analytics'
import { notifyMarketingConsentChanged } from '@/components/analytics/BakeryAdsTags'
import type { MarketingConsent } from '@/lib/workspace/types'

function readStoredConsent(): MarketingConsent {
  if (typeof window === 'undefined') return DEFAULT_MARKETING_CONSENT
  try {
    return normalizeMarketingConsent(window.localStorage.getItem(MARKETING_CONSENT_STORAGE_KEY))
  } catch {
    return DEFAULT_MARKETING_CONSENT
  }
}

function writeStoredConsent(consent: MarketingConsent) {
  try {
    window.localStorage.setItem(MARKETING_CONSENT_STORAGE_KEY, consent)
  } catch {
    // Consent stays denied if local storage is unavailable.
  }
}

export function MarketingConsentBanner() {
  const [consent, setConsent] = useState<MarketingConsent>(DEFAULT_MARKETING_CONSENT)
  const [ready, setReady] = useState(false)
  const [chosen, setChosen] = useState(false)
  const [editing, setEditing] = useState(false)

  useEffect(() => {
    const stored = readStoredConsent()
    setConsent(stored)
    try {
      setChosen(Boolean(window.localStorage.getItem(MARKETING_CONSENT_STORAGE_KEY)))
    } catch {
      setChosen(false)
    }
    setReady(true)
  }, [])

  function save(next: MarketingConsent) {
    writeStoredConsent(next)
    setConsent(next)
    setChosen(true)
    setEditing(false)
    notifyMarketingConsentChanged()
  }

  const pixelsOn = marketingPixelsEnabled(consent)

  if (!ready) {
    return null
  }

  if (!editing && chosen) {
    return (
      <div className="df-consent df-consent-quiet">
        <p>
          Marketing consent is {consent}. Marketing pixels stay {pixelsOn ? 'eligible on a bakery shop or site that stored tracking IDs' : 'off'}.
          {publicPagesSetAdvertisingCookies() ? '' : ' DoughForge pages do not set advertising cookies.'}
        </p>
        <button type="button" className="secondary" onClick={() => setEditing(true)}>Change marketing consent</button>
      </div>
    )
  }

  return (
    <div className="df-consent" role="dialog" aria-labelledby="df-consent-title" aria-describedby="df-consent-copy">
      <h2 id="df-consent-title">Marketing consent</h2>
      <p id="df-consent-copy">
        Essential sign-in cookies can run without marketing consent. First-party page views stay cookieless.
        Marketing pixels stay off unless you grant consent. After consent, a bakery shop or site may load that bakery’s Meta or Google tag. DoughForge pages do not set advertising cookies.
      </p>
      <div className="df-consent-actions">
        <button type="button" className="secondary" onClick={() => save('denied')}>Keep marketing off</button>
        <button type="button" onClick={() => save('granted')}>Allow marketing later</button>
      </div>
    </div>
  )
}
