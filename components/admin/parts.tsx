import type { ReactNode } from 'react'
import type { Tally } from '@/lib/admin/pageViews'
import styles from './admin.module.css'

const DATE = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' })
const TIME = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })

export const showDate = (value: Date | string) => DATE.format(new Date(value))
export const showTime = (value: Date | string) => `${TIME.format(new Date(value))} UTC`
export const showNumber = (value: number) => value.toLocaleString('en-US')
export const showUsd = (value: number) => value > 0 && value < 0.01 ? 'Under $0.01' : `$${value.toFixed(2)}`

// Page addresses are typed by hand sometimes, so anything odd becomes page 1.
export function pageNumber(value: unknown): number {
  const page = Number(value)
  return Number.isInteger(page) && page >= 1 && page <= 10_000 ? page : 1
}

export function searchText(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, 100) : ''
}

export function Stat({ value, label, note }: { value: string; label: string; note?: string }) {
  return <div className={styles.stat}><strong>{value}</strong>{label}{note ? <span>{note}</span> : null}</div>
}

export function Tag({ children, stopped }: { children: ReactNode; stopped?: boolean }) {
  return <span className={stopped ? `${styles.tag} ${styles.stopped}` : styles.tag}>{children}</span>
}

export function Search({ label, value }: { label: string; value: string }) {
  return (
    <form className={styles.search} role="search">
      <label>{label}<input type="search" name="q" defaultValue={value} maxLength={100} /></label>
      <button type="submit">Search</button>
    </form>
  )
}

export function Pager({ page, size, total, search = '' }: { page: number; size: number; total: number; search?: string }) {
  const pages = Math.max(1, Math.ceil(total / size))
  if (pages === 1 && page === 1) return null
  const href = (to: number) => `?${new URLSearchParams({ ...(search && { q: search }), page: String(to) })}`
  return (
    <nav className={styles.pager} aria-label="Pages">
      {page > 1 ? <a href={href(Math.min(page - 1, pages))}>← Newer</a> : null}
      <span>Page {page} of {pages}</span>
      {page < pages ? <a href={href(page + 1)}>Older →</a> : null}
    </nav>
  )
}

export function TallyTable({ title, rows, empty, note }: { title: string; rows: Tally[]; empty: string; note?: string }) {
  return (
    <section className={`card ${styles.section}`}>
      <h2>{title}</h2>
      {note ? <p>{note}</p> : null}
      {rows.length ? (
        <table className={styles.table}>
          <tbody>{rows.map(({ label, count }) => <tr key={label}><th scope="row">{label}</th><td>{showNumber(count)}</td></tr>)}</tbody>
        </table>
      ) : <p>{empty}</p>}
    </section>
  )
}
