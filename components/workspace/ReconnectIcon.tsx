import { AlertCircle, CalendarClock } from 'lucide-react'
import type { ReconnectState } from '@/lib/connections/reconnect'
import styles from './reconnect.module.css'

export function ReconnectIcon({ state, label }: { state: ReconnectState; label?: string }) {
  const Icon = state === 'due' ? AlertCircle : CalendarClock
  return (
    <Icon
      size={16} className={`${styles.icon} ${styles[state]}`}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    />
  )
}

export function reconnectDay(by: string, timeZone = 'UTC'): string {
  return new Date(by).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone })
}
