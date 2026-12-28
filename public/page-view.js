// Counts one view of /studio.html, which isn't part of Next.js. Sends the same details as
// lib/workspace/pageView.ts, so change both together. No cookie and no visitor ID. The page
// moves on straight away, so the request is allowed to finish after it.
(function () {
  try {
    if (localStorage.getItem('doughforge.skipPageViews') === '1') return
  } catch (error) {
    // Storage is blocked, so there's no owner mark to respect.
  }
  var site = ''
  try {
    site = new URL(document.referrer).host
  } catch (error) {
    // No referring page.
  }
  var query = new URLSearchParams(location.search)
  function tag(name) {
    return (query.get('utm_' + name) || '').slice(0, 60) || undefined
  }
  fetch('/api/analytics/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'omit',
    keepalive: true,
    body: JSON.stringify({
      name: 'page_view',
      path: location.pathname,
      surface: 'doughforge',
      visit: { referrer: site, source: tag('source'), medium: tag('medium'), campaign: tag('campaign') },
    }),
  }).catch(function () {})
})()
