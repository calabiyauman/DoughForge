import type { ReactNode } from 'react'
import { AppChrome } from '@/components/brand/AppChrome'
import { isLegalReady, LEGAL, type LegalDetails } from '@/lib/legal'
import styles from './legal.module.css'

export function LegalPage({ title, intro, children, details = LEGAL }: {
  title: string
  intro: string
  children: ReactNode
  details?: LegalDetails
}) {
  return (
    <AppChrome>
      <main id="main-content" className={styles.page}>
        <h1>{title}</h1>
        {isLegalReady(details)
          ? <p>Effective {details.effectiveDate}. DoughForge is run by {details.businessName}.</p>
          : (
            <aside className={styles.draft} aria-label="Draft notice">
              <strong>Draft, not in effect.</strong> This page still needs a legal business name, a contact email, an effective date and a lawyer’s review.
            </aside>
          )}
        <p>{intro}</p>
        {children}
      </main>
    </AppChrome>
  )
}

export function LegalContact({ details = LEGAL }: { details?: LegalDetails }) {
  return isLegalReady(details)
    ? <a href={`mailto:${details.contactEmail}`}>{details.contactEmail}</a>
    : <strong>[contact email to be added]</strong>
}
