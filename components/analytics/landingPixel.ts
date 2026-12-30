// The consent-gated Meta Pixel for the home page. Kept apart from the component so tests can run it.

const PIXEL_ID = '1676988853678523'
export const STORAGE_KEY = 'df-landing-ad-measurement-v1'
const PLACEMENTS = ['hero', 'nav', 'pricing', 'early_access_form']
export type Choice = 'allow' | 'decline'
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
let leadSent = false

function isProductionLanding() {
  return typeof window !== 'undefined' &&
    ['www.doughforge.com', 'doughforge.com'].includes(window.location.hostname) &&
    window.location.pathname === '/'
}

export function getChoice(): Choice | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY)
    return value === 'allow' || value === 'decline' ? value : null
  } catch {
    return null
  }
}

export function setChoice(choice: Choice) {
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

export function applyChoice(choice: Choice | null) {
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

export function trackSignupClick(placement: string | null | undefined) {
  if (!enabled || !isProductionLanding() || !placement || !PLACEMENTS.includes(placement)) return
  ;(window as PixelWindow).fbq?.('trackSingleCustom', PIXEL_ID, 'SignupClick', { placement })
}

/** Called after a successful early-access response, never with form data. Once per page load. */
export function trackEarlyAccessLead() {
  if (!enabled || leadSent || !isProductionLanding()) return
  leadSent = true
  try {
    ;(window as PixelWindow).fbq?.('trackSingle', PIXEL_ID, 'Lead', {
      content_name: 'DoughForge early access',
    })
  } catch {
    // Measurement must never change the result of an early access request.
  }
}
