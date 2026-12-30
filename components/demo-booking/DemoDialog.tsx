'use client'

import { useEffect, useRef } from 'react'
import { DemoPanel } from './DemoPanel'
import styles from './demo-booking.module.css'

const TITLE_ID = 'demo-dialog-title'
const NOTE_ID = 'demo-dialog-note'

// Opens over the page once someone is on the list. A native dialog keeps the keyboard inside it,
// closes on Escape and hides the rest of the page from screen readers.
export function DemoDialog({ token, note, contactEmail, onClose }: { token: string; note: string; contactEmail: string; onClose: (finished: boolean) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const finished = useRef(false)
  useEffect(() => { dialog.current?.showModal() }, [])

  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby={TITLE_ID} aria-describedby={NOTE_ID} onClose={() => onClose(finished.current)}>
      {/* The window covers the confirmation on the page, so it repeats it. */}
      <p id={NOTE_ID} className={styles.joined}>{note}</p>
      <DemoPanel token={token} contactEmail={contactEmail} inWindow={{
        title: 'Want a quick demo?', titleId: TITLE_ID, close: () => dialog.current?.close(), onFinished: () => { finished.current = true },
      }} />
    </dialog>
  )
}
