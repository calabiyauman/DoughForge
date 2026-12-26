'use client'

import { useEffect, useState } from 'react'
import {
  bakeryAdsTagsShouldLoad,
  isGoogleAdsId,
  isGoogleConversionLabel,
  isMetaPixelId,
} from '@/lib/workspace/ads'
import {
  DEFAULT_MARKETING_CONSENT,
  MARKETING_CONSENT_STORAGE_KEY,
  marketingPixelsEnabled,
  normalizeMarketingConsent,
} from '@/lib/workspace/analytics'
import type { MarketingConsent, PublicBakeryAdsTags } from '@/lib/workspace/types'

const CONSENT_EVENT = 'doughforge-marketing-consent'

function readStoredConsent(): MarketingConsent {
  if (typeof window === 'undefined') return DEFAULT_MARKETING_CONSENT
  try {
    return normalizeMarketingConsent(window.localStorage.getItem(MARKETING_CONSENT_STORAGE_KEY))
  } catch {
    return DEFAULT_MARKETING_CONSENT
  }
}

function loadMetaPixel(pixelId: string) {
  if (!isMetaPixelId(pixelId) || document.getElementById('df-meta-pixel')) return
  const stub = window as Window & { fbq?: (...args: unknown[]) => void }
  if (!stub.fbq) {
    const queue: unknown[][] = []
    const fbq = ((...args: unknown[]) => {
      queue.push(args)
    }) as ((...args: unknown[]) => void) & { queue?: unknown[][] }
    fbq.queue = queue
    stub.fbq = fbq
  }
  const script = document.createElement('script')
  script.id = 'df-meta-pixel'
  script.async = true
  script.src = 'https://connect.facebook.net/en_US/fbevents.js'
  script.onload = () => {
    stub.fbq?.('init', pixelId)
    stub.fbq?.('track', 'PageView')
  }
  document.head.appendChild(script)
}

function loadGoogleAds(adsId: string, conversionLabel: string) {
  if (!isGoogleAdsId(adsId) || document.getElementById('df-google-ads')) return
  const stub = window as Window & { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void }
  stub.dataLayer = stub.dataLayer ?? []
  stub.gtag = stub.gtag ?? ((...args: unknown[]) => {
    stub.dataLayer?.push(args)
  })
  const script = document.createElement('script')
  script.id = 'df-google-ads'
  script.async = true
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(adsId)}`
  script.onload = () => {
    stub.gtag?.('js', new Date())
    stub.gtag?.('config', adsId)
    if (conversionLabel && isGoogleConversionLabel(conversionLabel)) {
      stub.gtag?.('event', 'page_view', { send_to: `${adsId}/${conversionLabel}` })
    }
  }
  document.head.appendChild(script)
}

export function BakeryAdsTags({ tags }: { tags: PublicBakeryAdsTags }) {
  const [consent, setConsent] = useState<MarketingConsent>(DEFAULT_MARKETING_CONSENT)

  useEffect(() => {
    const sync = () => setConsent(readStoredConsent())
    sync()
    window.addEventListener(CONSENT_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(CONSENT_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])

  useEffect(() => {
    if (!bakeryAdsTagsShouldLoad(marketingPixelsEnabled(consent), tags)) return
    if (tags.metaPixelId) loadMetaPixel(tags.metaPixelId)
    if (tags.googleAdsId) loadGoogleAds(tags.googleAdsId, tags.googleConversionLabel)
  }, [consent, tags])

  return null
}

export function notifyMarketingConsentChanged() {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new Event(CONSENT_EVENT))
}
