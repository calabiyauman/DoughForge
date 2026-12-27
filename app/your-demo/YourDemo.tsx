'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { CalendarLink, DemoDetails } from '@/components/demo-booking/DemoDetails'
import { demoRequest, DemoRequestError, errorText, visitorTimeZone } from '@/components/demo-booking/demoRequest'
import styles from '@/components/demo-booking/demo-booking.module.css'
import { TimePicker } from '@/components/demo-booking/TimePicker'
import { useLinkToken } from '@/components/demo-booking/useLinkToken'
import type { DemoStatus, DemoView } from '@/lib/demoBooking/types'

type Step = 'details' | 'moving' | 'cancelling'

function heading(status: DemoStatus, open: boolean): string {
  switch (status) {
    case 'requested': return 'You asked for a demo'
    case 'booked': return open ? 'Your demo is booked' : 'This demo has started or finished'
    case 'cancelled': return 'This demo is cancelled'
    case 'done': case 'no-show': return 'This demo is over'
    default: {
      const exhaustive: never = status
      return exhaustive
    }
  }
}

export function YourDemo({ contactEmail }: { contactEmail: string }) {
  const token = useLinkToken()
  const [demo, setDemo] = useState<DemoView | null>(null)
  const [step, setStep] = useState<Step>('details')
  const [times, setTimes] = useState<string[]>([])
  const [chosen, setChosen] = useState('')
  const [calendar, setCalendar] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [timeZone, setTimeZone] = useState('UTC')
  const title = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    setTimeZone(visitorTimeZone())
    setDemo(null)
    setStep('details')
    setCalendar('')
    setMessage('')
    setError(token === null ? 'Part of this link is missing. Open the whole link from your email.' : '')
    if (!token) return
    let current = true
    demoRequest('view', token)
      .then(reply => { if (current) setDemo(reply.demo) })
      .catch(problem => { if (current) setError(errorText(problem)) })
    return () => { current = false }
  }, [token])

  async function run(work: (key: string) => Promise<void>) {
    if (!token) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await work(token)
      title.current?.focus()
    } catch (problem) {
      setError(errorText(problem))
    } finally {
      setBusy(false)
    }
  }

  const loadTimes = async (key: string) => {
    const open = await demoRequest('other-times', key)
    setTimes(open.times)
    setChosen(open.times[0] ?? '')
    setStep('moving')
  }
  const cancel = () => run(async key => {
    setDemo((await demoRequest('cancel', key)).demo)
    setCalendar('')
    setStep('details')
  })
  function move(event: FormEvent) {
    event.preventDefault()
    void run(async key => {
      try {
        const moved = await demoRequest('move', key, { start: chosen })
        setDemo(moved.demo)
        setCalendar(moved.calendar)
        setMessage(moved.emailed ? 'Your demo has moved. We’ve emailed you the new details.' : 'Your demo has moved. We couldn’t confirm that an email was sent, so please note the new time.')
        setStep('details')
      } catch (problem) {
        // Someone else took it, so show what's left.
        if (problem instanceof DemoRequestError && problem.code === 'time_taken') await loadTimes(key)
        throw problem
      }
    })
  }

  const problem = error ? <p className="error" role="alert">{error}</p> : null
  const help = <p>Need help? Email <a href={`mailto:${contactEmail}`}>{contactEmail}</a>.</p>
  if (!demo) return <div className="card">{problem ?? <p role="status">Loading your demo…</p>}{help}</div>

  function actions(open: boolean) {
    switch (step) {
      case 'details': return open ? (
        <div className={styles.buttons}>
          {calendar ? <CalendarLink calendar={calendar} className={styles.calendar} /> : null}
          <button type="button" disabled={busy} onClick={() => void run(loadTimes)}>Change the time</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => setStep('cancelling')}>Cancel the demo…</button>
        </div>
      ) : null
      case 'moving': return times.length ? (
        <form onSubmit={move}>
          <TimePicker times={times} chosen={chosen} onChoose={setChosen} timeZone={timeZone} />
          <div className={styles.buttons}>
            <button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Move my demo'}</button>
            <button type="button" className="secondary" disabled={busy} onClick={() => setStep('details')}>Keep the current time</button>
          </div>
        </form>
      ) : (
        <>
          <p>No other times are open right now. Email us and we’ll find one.</p>
          <div className={styles.buttons}><button type="button" className="secondary" onClick={() => setStep('details')}>Go back</button></div>
        </>
      )
      case 'cancelling': return (
        <>
          <p>Cancel this demo?</p>
          <div className={styles.buttons}>
            <button type="button" disabled={busy} onClick={() => void cancel()}>{busy ? 'Cancelling…' : 'Yes, cancel it'}</button>
            <button type="button" className="secondary" disabled={busy} onClick={() => setStep('details')}>Keep it</button>
          </div>
        </>
      )
      default: {
        const exhaustive: never = step
        return exhaustive
      }
    }
  }

  return (
    <div className="card">
      <h2 ref={title} tabIndex={-1} style={{ outline: 'none' }}>{heading(demo.status, demo.open)}</h2>
      <p role="status">{message}</p>
      {problem}
      {demo.open ? <DemoDetails demo={demo} timeZone={timeZone} /> : null}
      {actions(demo.open)}
      {help}
    </div>
  )
}
