import type { ReactNode } from 'react'
import { describeLeftAfterCost, PRODUCT_COST_NOTE } from '@/lib/workspace/productCost'
import { formatCents } from '@/lib/workspace/sales'
import { dateSpan, leftOutNote, salesPeriodLabel, type SalesReport as Report } from '@/lib/workspace/salesReport'
import { SALES_PERIODS, type SalesPeriodChoice, type SalesSummary } from '@/lib/workspace/types'
import styles from './sales.module.css'

const count = (value: number) => value.toLocaleString('en-US')

function Choice({ href, current, children }: { href: string; current: boolean; children: ReactNode }) {
  return <a href={href} aria-current={current ? 'true' : undefined}>{children}</a>
}

// Every row on this table is for the dates in the heading, and the rows add up to the total.
export function SalesLines({ summary, label }: { summary: SalesSummary; label: string }) {
  return (
    <table className={styles.table} aria-label={label}>
      <thead><tr><th scope="col">Product</th><th scope="col">Sold</th><th scope="col">Sales</th></tr></thead>
      <tbody>
        {summary.lines.map((line) => (
          <tr key={`${line.kind}-${line.name}`}>
            <th scope="row"><strong>{line.name}</strong><small>{describeLeftAfterCost(line)}</small></th>
            <td>{count(line.quantity)}</td>
            <td>{formatCents(line.revenueCents)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot><tr><th scope="row">Total</th><td>{count(summary.quantity)}</td><td>{formatCents(summary.revenueCents)}</td></tr></tfoot>
    </table>
  )
}

function Comparison({ comparison: { all, places }, label }: { comparison: NonNullable<Report['comparison']>; label: string }) {
  const columns = [...places.map(({ id, name, summary }) => ({ id, name, summary })), { id: 'all', name: 'All', summary: all }]
  const cell = (summary: SalesSummary, name: string, kind: string) => {
    const line = summary.lines.find((entry) => entry.name === name && entry.kind === kind)
    return line ? <>{formatCents(line.revenueCents)}<small>{count(line.quantity)} sold</small></> : '–'
  }
  return (
    <div className={styles.scroll} tabIndex={0} role="region" aria-label={label}>
      <table className={styles.table}>
        <thead><tr><th scope="col">Product</th>{columns.map(({ id, name }) => <th key={id} scope="col">{name}</th>)}</tr></thead>
        <tbody>
          {all.lines.map(({ kind, name }) => (
            <tr key={`${kind}-${name}`}><th scope="row">{name}</th>{columns.map(({ id, summary }) => <td key={id}>{cell(summary, name, kind)}</td>)}</tr>
          ))}
        </tbody>
        <tfoot><tr><th scope="row">Total</th>{columns.map(({ id, summary }) => <td key={id}>{formatCents(summary.revenueCents)}<small>{count(summary.quantity)} sold</small></td>)}</tr></tfoot>
      </table>
    </div>
  )
}

export function SalesReport({ report, base, importHref }: { report: Report; base: string; importHref: string }) {
  const { period, place, places, summary, comparison, goals, unsold, lastSale } = report
  const link = (nextPeriod: SalesPeriodChoice, nextPlace: string) => `${base}?period=${nextPeriod}${nextPlace ? `&location=${encodeURIComponent(nextPlace)}` : ''}`
  const dates = summary.startDate ? dateSpan(summary.startDate, summary.endDate) : ''
  const placeName = places.find(({ id }) => id === place)?.name
  const title = `${salesPeriodLabel(period)}${placeName ? `, ${placeName}` : ''}`
  return (
    <div className="card">
      <h2>Imported sales</h2>
      <nav className={styles.choices} aria-label="Dates">
        {SALES_PERIODS.map((entry) => <Choice key={entry} href={link(entry, place)} current={entry === period}>{salesPeriodLabel(entry)}</Choice>)}
      </nav>
      {places.length ? (
        <nav className={styles.choices} aria-label="Location">
          {[{ id: '', name: 'All locations' }, ...places].map(({ id, name }) => <Choice key={id} href={link(period, id)} current={id === place}>{name}</Choice>)}
        </nav>
      ) : null}
      <h3>{title}</h3>
      {dates ? <p className="muted">{dates}</p> : null}
      {summary.rows ? (
        <>
          <dl className="numbers">
            <div><dt>Sales</dt><dd>{formatCents(summary.revenueCents)}</dd></div>
            <div><dt>Items sold</dt><dd>{count(summary.quantity)}</dd></div>
          </dl>
          {goals.map((note) => <p key={note}>{note}</p>)}
          <SalesLines summary={summary} label={`${title}, ${dates}`} />
          {summary.lines.some(({ costCents }) => costCents !== null) ? <p className="muted">{PRODUCT_COST_NOTE}</p> : null}
          {unsold.length ? <p className="muted">No sales in these dates: {unsold.join(', ')}.</p> : null}
        </>
      ) : (
        <p>No imported sales in these dates.{lastSale ? ` The most recent are from ${dateSpan(lastSale, lastSale)}.` : ''} <a href={importHref}>Import sales</a></p>
      )}
      {summary.leftOut ? <p>{leftOutNote(summary)} <a href={link('all', place)}>See all recorded sales</a></p> : null}
      {comparison?.all.rows ? (
        <>
          <h3>Locations side by side</h3>
          <p className="muted">{salesPeriodLabel(period)}{comparison.all.startDate ? `, ${dateSpan(comparison.all.startDate, comparison.all.endDate)}` : ''}</p>
          <Comparison comparison={comparison} label="Sales at each location" />
        </>
      ) : null}
    </div>
  )
}