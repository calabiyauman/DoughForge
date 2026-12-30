'use client'

import { useEffect, useState } from 'react'
import {
  bakeryAdsAreConfigured,
  bakeryAdsTagsShouldLoad,
  isGoogleAdsId,
  isGoogleConversionLabel,
  isMetaPixelId,
} from '@/lib/workspace/ads'
import {
  DEFAULT_MARKETING_CONSENT,
  MARKETING_CONSENT_STORAGE_KEY,
  marketingPixelsEnabled,
} from '@/lib/workspace/analytics'
import type { MarketingConsent, PublicBakeryAdsTags } from '@/lib/workspace/types'

import { MarketingConsentBanner } from './MarketingConsentBanner'

function loadMetaPixel(pixelId: string) {
  if (!isMetaPixelId(pixelId)) return
  const existing = document.getElementById('df-meta-pixel') as HTMLScriptElement | null
  if (existing) {
    if (existing.dataset.pixelId !== pixelId) window.location.reload()
    return
  }
  type Pixel = ((...args: unknown[]) => void) & { queue: unknown[][]; push: Pixel; loaded: boolean; version: string; callMethod?: (...args: unknown[]) => void }
  const stub = window as Window & { fbq?: Pixel; _fbq?: Pixel }
  if (!stub.fbq) {
    const fbq = ((...args: unknown[]) => {
      if (fbq.callMethod) fbq.callMethod.apply(fbq, args)
      else fbq.queue.push(args)
    }) as Pixel
    fbq.queue = []
    fbq.push = fbq
    fbq.loaded = true
    fbq.version = '2.0'
    stub.fbq = fbq
    stub._fbq = fbq
  }
  stub.fbq('set', 'autoConfig', false, pixelId)
  stub.fbq('init', pixelId)
  stub.fbq('trackSingle', pixelId, 'PageView')
  const script = document.createElement('script')
  script.id = 'df-meta-pixel'
  script.dataset.pixelId = pixelId
  script.async = true
  script.src = 'https://connect.facebook.net/en_US/fbevents.js'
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

export function BakeryAdsTags({tags,slug}:{tags:PublicBakeryAdsTags;slug:string}) {
  if(!bakeryAdsAreConfigured(tags))return null
  const storageKey=[MARKETING_CONSENT_STORAGE_KEY,slug,tags.metaPixelId,tags.googleAdsId].join(':')
  return <ScopedTags key={storageKey} storageKey={storageKey} tags={tags}/>
}

function ScopedTags({tags,storageKey}:{tags:PublicBakeryAdsTags;storageKey:string}) {
  const [consent,setConsent]=useState<MarketingConsent>(DEFAULT_MARKETING_CONSENT)
  useEffect(()=>{
    if (!bakeryAdsTagsShouldLoad(marketingPixelsEnabled(consent), tags)) {
      // Reset already-loaded third-party code when permission is withdrawn.
      if(document.getElementById('df-meta-pixel')||document.getElementById('df-google-ads')) window.location.reload()
      return
    }
    if(tags.metaPixelId)loadMetaPixel(tags.metaPixelId)
    if(tags.googleAdsId)loadGoogleAds(tags.googleAdsId,tags.googleConversionLabel)
  },[consent,tags])
  const providers=[tags.metaPixelId&&'Meta',tags.googleAdsId&&'Google'].filter(Boolean).join(' and ')
  return <MarketingConsentBanner storageKey={storageKey} providers={providers} notifyMarketingConsentChanged={setConsent}/>
}
