'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { trackEarlyAccessLead } from '@/components/analytics/LandingMetaPixel'
import { DemoDialog } from '@/components/demo-booking/DemoDialog'
import { CONSENT_TEXT, CONSENT_VERSION } from '@/lib/earlyAccess/consent'
import type { EarlyAccessContact } from '@/lib/earlyAccess/contact'
import { TRAP_FIELD } from '@/lib/earlyAccess/types'
import { SignupConfetti } from './SignupConfetti'
import styles from './early-access.module.css'

type DemoOffer = 'none' | 'open' | 'closed' | 'finished'

// Without a contact the form is closed.
export function EarlyAccess({ contact }: { contact: EarlyAccessContact | null }) {
  const [saved, setSaved] = useState('')
  const [demoToken, setDemoToken] = useState('')
  const [demo, setDemo] = useState<DemoOffer>('none')
  const [errors, setErrors] = useState<string[]>([])
  const [sending, setSending] = useState(false)
  const [celebrate, setCelebrate] = useState(false)
  const result = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (demo !== 'open' && (saved || errors.length)) result.current?.focus()
  }, [saved, errors, demo])

  // Let the thank-you and confetti show before the demo window covers the page.
  useEffect(() => {
    if (!saved || !demoToken || demo !== 'none') return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = window.setTimeout(() => setDemo('open'), reduce ? 0 : 1800)
    return () => window.clearTimeout(timer)
  }, [saved, demoToken, demo])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setErrors([])
    setSending(true)
    try {
      const response = await fetch('/api/early-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        body: JSON.stringify({ ...Object.fromEntries(form), marketingOptIn: form.get('marketingOptIn') === 'on', consentVersion: CONSENT_VERSION }),
      })
      const payload = await response.json()
      if (response.ok && typeof payload.message === 'string') {
        setSaved(payload.message)
        setCelebrate(true)
        trackEarlyAccessLead()
        if (typeof payload.demoToken === 'string') setDemoToken(payload.demoToken)
      } else setErrors(Array.isArray(payload.issues) && payload.issues.length ? payload.issues : [payload.error || 'Your request wasn’t saved. Please try again.'])
    } catch {
      setErrors(['We couldn’t confirm that your request was saved. Check your connection and send it again. Sending it twice is fine.'])
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      <section id="early-access" className={styles.section} aria-labelledby="early-access-title">
        <div>
          <h2 id="early-access-title">Get early access for your bakery</h2>
          <p>Join the early-access list for a workspace designed to help your bakery discover opportunities, develop products and grow with more informed decisions.</p>
        </div>
        {saved && contact ? (
          <div ref={result} tabIndex={-1} role="status" className={styles.panel}>
            <h3>Thank you</h3>
            <p>{saved}</p>
            <p>We’ll email you when there’s a place for your bakery.</p>
            {/* True for everyone: new, already on the list, or when no email could be sent. */}
            <p>Check your inbox and spam folder for a thank-you email. If there isn’t one, you’re still on the list.</p>
            {demo === 'closed' ? <button type="button" onClick={() => setDemo('open')}>Book a quick demo</button> : null}
            <p>To be removed from the list, email <a href={`mailto:${contact.contactEmail}`}>{contact.contactEmail}</a>.</p>
          </div>
        ) : contact ? (
          <form className={styles.panel} onSubmit={submit}>
            {errors.length ? (
              <div ref={result} tabIndex={-1} role="alert" className={styles.error}>
                {errors.map((message) => <p key={message}>{message}</p>)}
              </div>
            ) : null}
            <label>Email<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
            <div className={styles.pair}>
              <label>Your name (optional)<input name="name" autoComplete="name" maxLength={80} /></label>
              <label>Bakery name (optional)<input name="bakeryName" autoComplete="organization" maxLength={120} /></label>
            </div>
            <div className={styles.trap} aria-hidden="true">
              <label>Leave this empty<input name={TRAP_FIELD} tabIndex={-1} autoComplete="off" /></label>
            </div>
            <label className={styles.check}>
              <input type="checkbox" name="marketingOptIn" />
              <span>{CONSENT_TEXT} (Optional. You can join without this.)</span>
            </label>
            <button type="submit" disabled={sending} data-df-signup-click="early_access_form">{sending ? 'Sending…' : 'Join the early access list'}</button>
          </form>
        ) : (
          <div className={styles.panel}>
            <h3>Opening soon</h3>
            <p>We aren’t taking requests yet, so there’s nothing to fill in. Please check back.</p>
          </div>
        )}
      </section>
      <SignupConfetti active={celebrate} />
      {demo === 'open' && contact ? <DemoDialog token={demoToken} contactEmail={contact.contactEmail} onClose={(finished) => setDemo(finished ? 'finished' : 'closed')} /> : null}
    </>
  )
}
