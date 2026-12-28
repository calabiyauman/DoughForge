// Old Studio links end in a # part that the server never sees, so this page forwards them.
// It doesn't touch the work the Studio saved in this browser. The Campaigns page can bring that in.
(async () => {
  const pages = {
    '#trends': ['/workspace/trends#popular', '/demo#popular'],
    '#videos': ['/workspace/trends#videos', '/demo#videos'],
    '#planner': ['/workspace/trends#planner', '/demo#planner'],
    '#photos': ['/workspace/photos', '/demo#photos'],
    '#campaigns': ['/workspace/campaigns', '/demo#campaigns'],
    '#calendar': ['/workspace/calendar', '/demo#calendar'],
    '#nudges': ['/workspace/calendar#reminders', '/demo#reminders'],
    '#settings': ['/workspace/settings', '/demo'],
  }
  const hash = location.hash.toLowerCase()
  const [workspace, demo] = Object.hasOwn(pages, hash) ? pages[hash] : ['/workspace', '/demo']
  let signedIn = false
  try {
    const response = await fetch('/api/auth/get-session', { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(4000) })
    signedIn = response.ok && !!(await response.json())?.user
  } catch {
    // The demo works for everyone.
  }
  location.replace(signedIn ? workspace : demo)
})()
