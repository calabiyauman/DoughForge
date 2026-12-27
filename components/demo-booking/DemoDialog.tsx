'use client'

import { useEffect, useRef } from 'react'
import { DemoPanel } from './DemoPanel'
import styles from './demo-booking.module.css'

const TITLE_ID = 'demo-dialog-title'

// Opens over the page once someone is on the list. A native dialog keeps the keyboard inside it,
// closes on Escape and hides the rest of the page from screen readers.
export function DemoDialog({ token, contactEmail, onClose }: { token: string; contactEmail: string; onClose: (finished: boolean) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const finished = useRef(false)
  useEffect(() => { dialog.current?.showModal() }, [])

  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby={TITLE_ID} onClose={() => onClose(finished.current)}>
      <DemoPanel token={token} contactEmail={contactEmail} inWindow={{
        title: 'You’re on the list. Want a quick demo?', titleId: TITLE_ID, close: () => dialog.current?.close(), onFinished: () => { finished.current = true },
      }} />
    </dialog>
  )
}
