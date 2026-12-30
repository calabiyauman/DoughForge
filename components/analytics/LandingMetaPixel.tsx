'use client'

import { useEffect, useState } from 'react'
import { applyChoice, getChoice, setChoice, STORAGE_KEY, trackSignupClick, type Choice } from './landingPixel'
import styles from './landing-meta-pixel.module.css'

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
      if (!(event.target instanceof Element)) return
      trackSignupClick(event.target.closest('[data-df-signup-click]')?.getAttribute('data-df-signup-click'))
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
