'use client'

import { useEffect, useState } from 'react'
import { subscriptionEvent } from '@/lib/analytics/subscription'
import styles from './landing-meta-pixel.module.css'

const PIXEL_ID = '1676988853678523'
const STORAGE_KEY = 'df-landing-ad-measurement-v1'
type Choice = 'allow' | 'decline'
type Pixel = {
  (...args: unknown[]): void
  callMethod?: (...args: unknown[]) => void
  queue: unknown[][]
  push: Pixel
  loaded: boolean
  version: string
}
type PixelWindow = Window & { fbq?: Pixel; _fbq?: Pixel }

let enabled = false
let initialized = false
let pageViewed = false

function isProductionLanding() {
  return typeof window !== 'undefined' &&
    ['www.doughforge.com', 'doughforge.com'].includes(window.location.hostname) &&
    window.location.pathname === '/'
}

function getChoice(): Choice | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY)
    return value === 'allow' || value === 'decline' ? value : null
  } catch {
    return null
  }
}

function setChoice(choice: Choice) {
  try {
    window.localStorage.setItem(STORAGE_KEY, choice)
  } catch {
    // Continue with the current page choice when storage is unavailable.
  }
}

function installPixel() {
  const w = window as PixelWindow
  if (!w.fbq) {
    const pixel = ((...args: unknown[]) => {
      if (pixel.callMethod) pixel.callMethod.apply(pixel, args)
      else pixel.queue.push(args)
    }) as Pixel
    pixel.queue = []
    pixel.push = pixel
    pixel.loaded = true
    pixel.version = '2.0'
    w.fbq = pixel
    w._fbq = pixel
    const script = document.createElement('script')
    script.async = true
    script.src = 'https://connect.facebook.net/en_US/fbevents.js'
    document.head.appendChild(script)
  }
  return w.fbq
}

function applyChoice(choice: Choice | null) {
  if (!isProductionLanding()) return
  if (choice !== 'allow') {
    enabled = false
    if (initialized) (window as PixelWindow).fbq?.('consent', 'revoke')
    return
  }
  enabled = true
  const pixel = installPixel()
  pixel('consent', 'grant')
  if (!initialized) {
    // Track only our explicit events, without automatic event configuration or
    // advanced matching data from the early access form.
    pixel('set', 'autoConfig', false, PIXEL_ID)
    pixel('init', PIXEL_ID)
    initialized = true
  }
  if (!pageViewed) {
    pixel('trackSingle', PIXEL_ID, 'PageView')
    pageViewed = true
  }
}

/** Called after a successful early-access response, never with form data. */
export function trackEarlyAccessLead() {
  if (!enabled || !isProductionLanding()) return
  try {
    ;(window as PixelWindow).fbq?.('trackSingle', PIXEL_ID, 'Lead', {
      content_name: 'DoughForge early access',
    })
  } catch {
    // Measurement must never change the result of an early access request.
  }
}

// Call on the buyer's clean landing page after verified activation, never from a URL flag.
export function trackPaidSubscription(receipt: Parameters<typeof subscriptionEvent>[0]) {
  if (!isProductionLanding() || window.location.search || window.location.hash) return
  try {
    const event = subscriptionEvent(receipt, getChoice() === 'allow')
    if (!event) return
    const key = 'df-subscribe-' + event.eventID
    if (window.localStorage.getItem(key)) return
    applyChoice('allow')
    const pixel = (window as PixelWindow).fbq
    if (!enabled || !pixel) return
    const { value, currency, eventID } = event
    pixel('trackSingle', PIXEL_ID, 'Subscribe', { value, currency }, { eventID })
    window.localStorage.setItem(key, '1')
  } catch {
    // Ad measurement must never block access.
  }
}

export function LandingMetaPixel() {
  const [choice, setCurrentChoice] = useState<Choice | null>(null)
  const [ready, setReady] = useState(false)
  const [editing, setEditing] = useState(false)

  useEffect(() => {
    const initial = getChoice()
    setCurrentChoice(initial)
    setReady(true)
    applyChoice(initial)

    function onStorage(event: StorageEvent) {
      if (event.key !== STORAGE_KEY && event.key !== null) return
      const next = getChoice()
      setCurrentChoice(next)
      applyChoice(next)
    }

    function onClick(event: MouseEvent) {
      if (!enabled || !isProductionLanding() || !(event.target instanceof Element)) return
      const placement = event.target.closest('[data-df-signup-click]')?.getAttribute('data-df-signup-click')
      if (placement !== 'hero' && placement !== 'early_access_form') return
      ;(window as PixelWindow).fbq?.('trackSingleCustom', PIXEL_ID, 'SignupClick', { placement })
    }
    window.addEventListener('storage', onStorage)
    document.addEventListener('click', onClick, true)
    return () => {
      window.removeEventListener('storage', onStorage)
      document.removeEventListener('click', onClick, true)
      applyChoice(null)
    }
  }, [])

  function choose(next: Choice) {
    setChoice(next)
    applyChoice(next)
    setCurrentChoice(next)
    setEditing(false)
  }

  if (!ready) return null

  return (
    <div className={styles.root} id="ad-measurement">
      {choice === null || editing ? (
        <section className={styles.panel} aria-label="Optional ad measurement">
          <div>
            <strong>Allow optional ad measurement?</strong>
            <p>Help us understand which ads lead to early access. Ad measurement stays off unless you allow it. <a href="/privacy">Privacy details</a></p>
          </div>
          <div className={styles.actions}>
            <button type="button" onClick={() => choose('decline')}>Decline</button>
            <button type="button" onClick={() => choose('allow')}>Allow</button>
          </div>
        </section>
      ) : (
        <button className={styles.preference} type="button" onClick={() => setEditing(true)}>
          Ad measurement preferences
        </button>
      )}
    </div>
  )
}
