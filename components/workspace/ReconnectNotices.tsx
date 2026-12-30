'use client'

import { useEffect, useState } from 'react'
import type { ReconnectNotice } from '@/lib/connections/reconnect'
import { ReconnectIcon, reconnectDay } from './ReconnectIcon'
import styles from './reconnect.module.css'

const keyOf = ({ provider, by, state }: ReconnectNotice) => `doughforge-reconnect:${provider}:${by}:${state}`

// Shown across the workspace to the owner when Facebook or Instagram needs reconnecting.
export function ReconnectNotices({ notices, timeZone }: { notices: ReconnectNotice[]; timeZone: string }) {
  const [hidden, setHidden] = useState<string[]>([])
  useEffect(() => {
    try {
      setHidden(notices.map(keyOf).filter(key => window.sessionStorage.getItem(key)))
    } catch { /* Without storage, the notice stays. */ }
  }, [notices])

  function hide(key: string) {
    setHidden(list => [...list, key])
    try { window.sessionStorage.setItem(key, '1') } catch { /* Hidden for this page only. */ }
  }

  const shown = notices.filter(notice => !hidden.includes(keyOf(notice)))
  if (!shown.length) return null
  return (
    <div className={styles.notices} role="region" aria-label="Connection reminders">
      {shown.map(notice => (
        <div key={keyOf(notice)} className={`${styles.notice} ${notice.state === 'due' ? styles.urgent : ''}`} role="status">
          <ReconnectIcon state={notice.state} />
          <p>
            {notice.state === 'due'
              ? <><strong>Reconnect {notice.name}.</strong> Your connection has expired. The details we saved are still here.</>
              : <><strong>Reconnect {notice.name} by {reconnectDay(notice.by, timeZone)}.</strong> {notice.name} connections need renewing every 60 days.</>}
          </p>
          <a href={`/workspace/connections#${notice.provider}`}>Reconnect</a>
          <button type="button" onClick={() => hide(keyOf(notice))} aria-label={`Hide the ${notice.name} reminder`}>Later</button>
        </div>
      ))}
    </div>
  )
}
