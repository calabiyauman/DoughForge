'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { EarlyAccessContact } from '@/lib/earlyAccess/contact'
import { MAX_HELP, MAX_LOCATIONS, POINTS_OF_SALE, TRAP_FIELD } from '@/lib/earlyAccess/types'
import { EarlyAccessNotice } from './EarlyAccessNotice'
import styles from './early-access.module.css'

// Without a contact the form is closed.
export function EarlyAccess({ contact }: { contact: EarlyAccessContact | null }) {
  const [saved, setSaved] = useState('')
  const [errors, setErrors] = useState<string[]>([])
  const [sending, setSending] = useState(false)
  const result = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (saved || errors.length) result.current?.focus()
  }, [saved, errors])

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
        body: JSON.stringify({
          ...Object.fromEntries(form),
          locations: Number(form.get('locations')),
          marketingOptIn: form.get('marketingOptIn') === 'on',
        }),
      })
      const payload = await response.json()
      if (response.ok && typeof payload.message === 'string') setSaved(payload.message)
      else setErrors(Array.isArray(payload.issues) && payload.issues.length ? payload.issues : [payload.error || 'Your request wasn’t saved. Please try again.'])
    } catch {
      setErrors(['We couldn’t confirm that your request was saved. Check your connection and send it again. Sending it twice is fine.'])
    } finally {
      setSending(false)
    }
  }

  return (
    <section id="early-access" className={styles.section} aria-labelledby="early-access-title">
      <div>
        <h2 id="early-access-title">Get early access for your bakery</h2>
        <p>Keep your products, orders, stock and sales in one place.</p>
      </div>
      {saved && contact ? (
        <div ref={result} tabIndex={-1} role="status" className={styles.panel}>
          <h3>Request received</h3>
          <p>{saved}</p>
          <p>We don’t send a confirmation email. We’ll write to you when there’s a place for your bakery.</p>
          <p>To be removed from the list, email <a href={`mailto:${contact.contactEmail}`}>{contact.contactEmail}</a>.</p>
        </div>
      ) : contact ? (
        <form className={styles.panel} onSubmit={submit}>
          {errors.length ? (
            <div ref={result} tabIndex={-1} role="alert" className={styles.error}>
              {errors.map((message) => <p key={message}>{message}</p>)}
            </div>
          ) : null}
          <div className={styles.pair}>
            <label>Your name<input name="name" autoComplete="name" maxLength={80} required /></label>
            <label>Email<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
          </div>
          <label>Bakery name<input name="bakeryName" autoComplete="organization" maxLength={120} required /></label>
          <div className={styles.pair}>
            <label>Number of locations<input name="locations" type="number" inputMode="numeric" min={1} max={MAX_LOCATIONS} defaultValue={1} required /></label>
            <label>Point of sale you use now
              <select name="pointOfSale" defaultValue="" required>
                <option value="" disabled>Choose one</option>
                {POINTS_OF_SALE.map((name) => <option key={name}>{name}</option>)}
              </select>
            </label>
          </div>
          <label>What do you most want help with? (optional)<textarea name="help" rows={3} maxLength={MAX_HELP} /></label>
          <div className={styles.trap} aria-hidden="true">
            <label>Leave this empty<input name={TRAP_FIELD} tabIndex={-1} autoComplete="off" /></label>
          </div>
          <label className={styles.check}>
            <input type="checkbox" name="marketingOptIn" />
            <span>Also email me DoughForge news and offers. You don’t need this for early access.</span>
          </label>
          <EarlyAccessNotice contact={contact} className={styles.notice} />
          <button type="submit" disabled={sending}>{sending ? 'Sending…' : 'Request early access'}</button>
        </form>
      ) : (
        <div className={styles.panel}>
          <h3>Opening soon</h3>
          <p>We aren’t taking requests yet, so there’s nothing to fill in. Please check back.</p>
        </div>
      )}
    </section>
  )
}
