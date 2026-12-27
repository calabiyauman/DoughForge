'use client'

import { DemoPanel } from '@/components/demo-booking/DemoPanel'
import styles from '@/components/demo-booking/demo-booking.module.css'
import { useLinkToken } from '@/components/demo-booking/useLinkToken'

export function BookDemo({ contactEmail }: { contactEmail: string }) {
  const token = useLinkToken()
  return (
    <div className={`${styles.dialog} ${styles.page}`}>
      {token ? <DemoPanel key={token} token={token} contactEmail={contactEmail} />
        : token === null ? <p role="alert" className={styles.error}>Part of this link is missing. Open the whole link from your email, or email <a href={`mailto:${contactEmail}`}>{contactEmail}</a>.</p>
          : <p role="status">Looking for open times…</p>}
    </div>
  )
}
