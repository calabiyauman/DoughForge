'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { BookedDemo, OpenTimes } from '@/lib/demoBooking/types'
import { CalendarLink, DemoDetails } from './DemoDetails'
import { demoRequest, DemoRequestError, errorText, visitorTimeZone } from './demoRequest'
import styles from './demo-booking.module.css'
import { TimePicker } from './TimePicker'

type Stage =
  | { name: 'loading' }
  | { name: 'failed' }
  | { name: 'choose'; open: OpenTimes }
  | { name: 'booked'; booked: BookedDemo }
  | { name: 'asked' }

// Opens over the page once someone is on the list. A native dialog keeps the keyboard inside it,
// closes on Escape and hides the rest of the page from screen readers.
export function DemoDialog({ token, contactEmail, onClose }: { token: string; contactEmail: string; onClose: (finished: boolean) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const [stage, setStage] = useState<Stage>({ name: 'loading' })
  const [chosen, setChosen] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [timeZone] = useState(visitorTimeZone)
  const finished = stage.name === 'booked' || stage.name === 'asked'

  async function load() {
    setStage({ name: 'loading' })
    setError('')
    try {
      const open = await demoRequest('times', token)
      setChosen(open.times[0] ?? '')
      setStage({ name: 'choose', open })
    } catch (problem) {
      setError(errorText(problem))
      setStage({ name: 'failed' })
    }
  }

  useEffect(() => {
    dialog.current?.showModal()
    void load()
    // Once, when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { heading.current?.focus() }, [stage.name])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const phone = String(new FormData(event.currentTarget).get('phone') ?? '')
    setBusy(true)
    setError('')
    try {
      if (chosen) setStage({ name: 'booked', booked: await demoRequest('book', token, { start: chosen, timeZone, phone }) })
      else {
        await demoRequest('ask', token, { timeZone, phone })
        setStage({ name: 'asked' })
      }
    } catch (problem) {
      // Someone else took it, so show what's left.
      if (problem instanceof DemoRequestError && problem.code === 'time_taken') await load()
      setError(errorText(problem))
    } finally {
      setBusy(false)
    }
  }

  const close = () => dialog.current?.close()

  function content() {
    switch (stage.name) {
      case 'loading': return (
        <>
          <p role="status">Looking for open times…</p>
          <div className={styles.buttons}><button type="button" className={styles.quiet} onClick={close}>No thanks</button></div>
        </>
      )
      case 'failed': return (
        <div className={styles.buttons}>
          <button type="button" onClick={() => void load()}>Try again</button>
          <button type="button" className={styles.quiet} onClick={close}>No thanks</button>
        </div>
      )
      case 'choose': {
        const { times, minutes, method } = stage.open
        return (
          <form onSubmit={submit}>
            {times.length
              ? <p>See DoughForge with us in about {minutes} minutes, by {method === 'phone' ? 'phone' : 'video call'}. Pick a time that suits you.</p>
              : <p>There are no times to pick right now. Ask for a demo and we’ll email you to find a time.</p>}
            {times.length ? <TimePicker times={times} chosen={chosen} onChoose={setChosen} timeZone={timeZone} /> : null}
            {method === 'phone' ? <label className={styles.field}>Phone number we should call<input name="phone" type="tel" autoComplete="tel" maxLength={30} required /></label> : null}
            <div className={styles.buttons}>
              <button type="submit" disabled={busy}>{busy ? 'Sending…' : times.length ? 'Book this time' : 'Ask for a demo'}</button>
              <button type="button" className={styles.quiet} onClick={close}>No thanks</button>
            </div>
          </form>
        )
      }
      case 'booked': {
        const { demo, emailed, calendar, manageToken } = stage.booked
        return (
          <>
            <DemoDetails demo={demo} timeZone={timeZone} />
            <p>{emailed
              ? 'We’ve emailed you these details, with a link to change or cancel.'
              : <>We couldn’t confirm that your email was sent, so please save these details. To change or cancel, save <a href={`/your-demo#token=${manageToken}`} target="_blank" rel="noreferrer">your demo link</a>.</>}</p>
            <div className={styles.buttons}>
              <CalendarLink calendar={calendar} className={styles.button} />
              <button type="button" className={styles.quiet} onClick={close}>Close</button>
            </div>
          </>
        )
      }
      case 'asked': return (
        <>
          <p>We’ll email you to find a time.</p>
          <div className={styles.buttons}><button type="button" onClick={close}>Close</button></div>
        </>
      )
      default: {
        const exhaustive: never = stage
        return exhaustive
      }
    }
  }

  function title(): string {
    switch (stage.name) {
      case 'loading': case 'failed': case 'choose': return 'You’re on the list. Want a quick demo?'
      case 'booked': return 'Your demo is booked'
      case 'asked': return 'Thanks for asking'
      default: {
        const exhaustive: never = stage
        return exhaustive
      }
    }
  }

  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="demo-dialog-title" onClose={() => onClose(finished)}>
      <h2 id="demo-dialog-title" ref={heading} tabIndex={-1}>{title()}</h2>
      {error ? <p role="alert" className={styles.error}>{error} You can also email <a href={`mailto:${contactEmail}`}>{contactEmail}</a>.</p> : null}
      {content()}
    </dialog>
  )
}
