import type { ReactNode } from 'react'
import { AppChrome } from '@/components/brand/AppChrome'
import { LEGAL, isLegalReady, legalEmail, type LegalDetails } from '@/lib/legal'
import styles from './legal.module.css'

export function LegalPage({ title, intro, children, updated, details = LEGAL }: {
  title: string
  intro: ReactNode
  children: ReactNode
  updated?: string
  details?: LegalDetails
}) {
  return (
    <AppChrome>
      <main id="main-content" className={styles.page}>
        <h1>{title}</h1>
        {updated ? <p>Last updated: {updated}</p> : isLegalReady(details) && <p>Effective {details.effectiveDate}. DoughForge is run by {details.businessName}.</p>}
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
