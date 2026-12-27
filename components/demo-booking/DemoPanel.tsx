'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { BookedDemo, OpenTimes } from '@/lib/demoBooking/types'
import { CalendarLink, DemoDetails } from './DemoDetails'
import { demoRequest, DemoRequestError, errorText, visitorTimeZone } from './demoRequest'
import styles from './demo-booking.module.css'
import { TimePicker } from './TimePicker'

type Stage =
  | { name: 'loading' }
  | { name: 'failed'; expired: boolean }
  | { name: 'choose'; open: OpenTimes }
  | { name: 'booked'; booked: BookedDemo }
  | { name: 'asked' }

// Picks a time, or asks for a demo when there are none. Used in the window after joining, and on
// /book-a-demo, which has its own heading and nothing to close.
export function DemoPanel({ token, contactEmail, inWindow }: {
  token: string
  contactEmail: string
  inWindow?: { title: string; titleId: string; close: () => void; onFinished: () => void }
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  const [stage, setStage] = useState<Stage>({ name: 'loading' })
  const [chosen, setChosen] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [timeZone] = useState(visitorTimeZone)

  async function load() {
    setStage({ name: 'loading' })
    setError('')
    try {
      const open = await demoRequest('times', token)
      setChosen(open.times[0] ?? '')
      setStage({ name: 'choose', open })
    } catch (problem) {
      setError(errorText(problem))
      setStage({ name: 'failed', expired: problem instanceof DemoRequestError && problem.code === 'expired' })
    }
  }

  useEffect(() => {
    void load()
    // Once, when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { heading.current?.focus() }, [stage.name])

  function finish(next: Stage) {
    setStage(next)
    inWindow?.onFinished()
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const phone = String(new FormData(event.currentTarget).get('phone') ?? '')
    setBusy(true)
    setError('')
    try {
      if (chosen) finish({ name: 'booked', booked: await demoRequest('book', token, { start: chosen, timeZone, phone }) })
      else {
        await demoRequest('ask', token, { timeZone, phone })
        finish({ name: 'asked' })
      }
    } catch (problem) {
      // Someone else took it, so show what's left.
      if (problem instanceof DemoRequestError && problem.code === 'time_taken') await load()
      setError(errorText(problem))
    } finally {
      setBusy(false)
    }
  }

  const noThanks = inWindow ? <button type="button" className={styles.quiet} onClick={inWindow.close}>No thanks</button> : null

  function content() {
    switch (stage.name) {
      case 'loading': return (
        <>
          <p role="status">Looking for open times…</p>
          {noThanks ? <div className={styles.buttons}>{noThanks}</div> : null}
        </>
      )
      case 'failed': return (
        <div className={styles.buttons}>
          {!stage.expired ? <button type="button" onClick={() => void load()}>Try again</button>
            : inWindow ? null : <a className={styles.button} href="/#early-access">Go to the early access form</a>}
          {noThanks}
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
              {noThanks}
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
              {inWindow ? <button type="button" className={styles.quiet} onClick={inWindow.close}>Close</button> : null}
            </div>
          </>
        )
      }
      case 'asked': return (
        <>
          <p>We’ll email you to find a time.</p>
          {inWindow ? <div className={styles.buttons}><button type="button" onClick={inWindow.close}>Close</button></div> : null}
        </>
      )
      default: {
        const exhaustive: never = stage
        return exhaustive
      }
    }
  }

  function title(): string | undefined {
    switch (stage.name) {
      case 'loading': case 'failed': case 'choose': return inWindow?.title
      case 'booked': return 'Your demo is booked'
      case 'asked': return 'Thanks for asking'
      default: {
        const exhaustive: never = stage
        return exhaustive
      }
    }
  }

  return (
    <>
      {title() ? <h2 id={inWindow?.titleId} ref={heading} tabIndex={-1}>{title()}</h2> : null}
      {error ? <p role="alert" className={styles.error}>{error} You can also email <a href={`mailto:${contactEmail}`}>{contactEmail}</a>.</p> : null}
      {content()}
    </>
  )
}
