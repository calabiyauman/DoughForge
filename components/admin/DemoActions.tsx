'use client'

import { useState, type FormEvent } from 'react'
import type { DemoStatus } from '@/lib/demoBooking/types'
import styles from './admin.module.css'
import { useAdminAction, type AdminRequest } from './useAdminAction'

type Open = 'time' | 'cancel' | 'note' | null

export function DemoActions({ id, who, stage, status, note, zone }: {
  id: string; who: string; stage: 'waiting' | 'upcoming' | 'past'; status: DemoStatus; note: string; zone: string
}) {
  const [open, setOpen] = useState<Open>(null)
  const { run, busy, error, message } = useAdminAction()
  const send = async (request: Omit<AdminRequest, 'target'>) => { if (await run({ ...request, target: id })) setOpen(null) }
  const answers = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    return (name: string) => String(form.get(name) ?? '')
  }
  const back = <button type="button" className="secondary" disabled={busy} onClick={() => setOpen(null)}>Go back</button>

  function panel() {
    switch (open) {
      case 'time': return (
        <form className={styles.form} onSubmit={event => { const answer = answers(event); void send({ action: 'set-demo-time', date: answer('date'), time: answer('time') }) }}>
          <p>In {zone}. You can choose any time, even outside your demo hours. We’ll email them.</p>
          <div className={styles.range}>
            <label>Date<input name="date" type="date" required /></label>
            <label>Time<input name="time" type="time" required /></label>
          </div>
          <div className={styles.buttons}><button type="submit" disabled={busy}>Save the time</button>{back}</div>
        </form>
      )
      case 'cancel': return (
        <>
          <p>{stage === 'waiting' ? `Close the request from ${who}? They won’t get an email.` : `Cancel the demo with ${who}? We’ll email them.`}</p>
          <div className={styles.buttons}><button type="button" disabled={busy} onClick={() => void send({ action: 'cancel-demo' })}>{stage === 'waiting' ? 'Yes, close it' : 'Yes, cancel it'}</button>{back}</div>
        </>
      )
      case 'note': return (
        <form className={styles.form} onSubmit={event => { const answer = answers(event); void send({ action: 'note-demo', note: answer('note') }) }}>
          <label>Private note<textarea name="note" rows={3} maxLength={2000} defaultValue={note} /></label>
          <div className={styles.buttons}><button type="submit" disabled={busy}>Save note</button>{back}</div>
        </form>
      )
      case null: return (
        <div className={styles.buttons}>
          {stage === 'waiting' ? <button type="button" aria-label={`Set a time for ${who}`} onClick={() => setOpen('time')}>Set a time</button> : null}
          {stage === 'upcoming' ? <button type="button" className="secondary" aria-label={`Move the demo with ${who}`} onClick={() => setOpen('time')}>Move</button> : null}
          {stage === 'past' ? null : <button type="button" className="secondary" aria-label={stage === 'waiting' ? `Close the request from ${who}` : `Cancel the demo with ${who}`} onClick={() => setOpen('cancel')}>{stage === 'waiting' ? 'Close…' : 'Cancel…'}</button>}
          {stage === 'past' && status !== 'cancelled' && status !== 'done' ? <button type="button" className="secondary" disabled={busy} aria-label={`Mark the demo with ${who} as done`} onClick={() => void send({ action: 'finish-demo', outcome: 'done' })}>Mark as done</button> : null}
          {stage === 'past' && status !== 'cancelled' && status !== 'no-show' ? <button type="button" className="secondary" disabled={busy} aria-label={`Mark the demo with ${who} as a no-show`} onClick={() => void send({ action: 'finish-demo', outcome: 'no-show' })}>No-show</button> : null}
          <button type="button" className="secondary" aria-label={`${note ? 'Edit the' : 'Add a'} note about ${who}`} onClick={() => setOpen('note')}>{note ? 'Edit note' : 'Add a note'}</button>
        </div>
      )
      default: {
        const exhaustive: never = open
        return exhaustive
      }
    }
  }

  return (
    <>
      {note && open !== 'note' ? <p style={{ whiteSpace: 'pre-wrap' }}>Note: {note}</p> : null}
      {error ? <p className="error" role="alert">{error}</p> : null}
      <p role="status" hidden={!message}>{message}</p>
      {panel()}
    </>
  )
}
