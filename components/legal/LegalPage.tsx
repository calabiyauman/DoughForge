import type { ReactNode } from 'react'
import { AppChrome } from '@/components/brand/AppChrome'
import { LEGAL, legalEmail, missingLegalDetails, type LegalDetails } from '@/lib/legal'
import styles from './legal.module.css'

const list = (items: string[]) => items.length < 2 ? items.join() : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`

export function LegalPage({ title, intro, children, details = LEGAL }: {
  title: string
  intro: string
  children: ReactNode
  details?: LegalDetails
}) {
  const missing = missingLegalDetails(details)
  return (
    <AppChrome>
      <main id="main-content" className={styles.page}>
        <h1>{title}</h1>
        {!missing.length
          ? <p>Effective {details.effectiveDate}. DoughForge is run by {details.businessName}.</p>
          : (
            <aside className={styles.draft} aria-label="Draft notice">
              <strong>Draft, not in effect.</strong> This page still needs {list(missing)}.
            </aside>
          )}
        <p>{intro}</p>
        {children}
      </main>
    </AppChrome>
  )
}

export function LegalContact({ details = LEGAL }: { details?: LegalDetails }) {
  const email = legalEmail(details)
  return email ? <a href={`mailto:${email}`}>{email}</a> : <strong>[contact email to be added]</strong>
}
