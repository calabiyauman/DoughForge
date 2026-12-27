'use client'

export default function WorkspaceError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  if (error.digest === 'bakery_suspended') {
    return (
      <main id="main-content">
        <h1>This bakery is paused</h1>
        <p>DoughForge has paused this bakery, so its workspace, shop and website are closed for now. Nothing has been deleted.</p>
        <p>Contact DoughForge to get it back.</p>
      </main>
    )
  }
  return (
    <main id="main-content">
      <h1>This page didn’t load</h1>
      <p>Your saved work hasn’t been changed.</p>
      <button type="button" onClick={reset}>Try again</button>
    </main>
  )
}
