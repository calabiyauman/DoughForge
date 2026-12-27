// Runs in the browser. public/page-view.js does the same for the Studio page, which isn't
// part of Next.js, so change both together.

// Set only in a site owner's own browser, by the admin pages. It holds no ID.
export const SKIP_PAGE_VIEWS = 'doughforge.skipPageViews'

export function skipsPageViews(): boolean {
  try {
    return window.localStorage.getItem(SKIP_PAGE_VIEWS) === '1'
  } catch {
    return false
  }
}

// The name of the website the visitor came from and the three campaign tags. The full
// address of that page and the rest of the query never leave the browser.
export function visitDetails(referrer: string, search: string) {
  let site = ''
  try {
    site = new URL(referrer).host
  } catch {
    // No referring page.
  }
  const query = new URLSearchParams(search)
  const tag = (name: string) => query.get(`utm_${name}`)?.slice(0, 60) || undefined
  return { referrer: site, source: tag('source'), medium: tag('medium'), campaign: tag('campaign') }
}
