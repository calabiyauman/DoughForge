import type { EarlyAccessContact } from '@/lib/earlyAccess/contact'
import { RETENTION_MONTHS } from '@/lib/earlyAccess/types'
import { isLegalReady } from '@/lib/legal'

// Describes what the form and lib/earlyAccess do. Change them together.
export function EarlyAccessNotice({ contact: { operatorName, contactEmail }, className }: { contact: EarlyAccessContact; className?: string }) {
  return (
    <section className={className} aria-label="How we use your details">
      <h3>How we use your details</h3>
      <ul>
        <li><strong>Who collects them:</strong> {operatorName}.</li>
        <li><strong>What we collect:</strong> your name, email, bakery name, number of locations, point of sale and what you’d like help with. To limit spam, we also keep a scrambled code made from your IP address for up to an hour.</li>
        <li><strong>Why:</strong> to contact you about early access.</li>
        <li><strong>Marketing:</strong> we send news and offers only if you tick the box. Email us to stop them.</li>
        <li><strong>How long:</strong> we delete your request after {RETENTION_MONTHS} months.</li>
        <li><strong>To be removed sooner:</strong> email <a href={`mailto:${contactEmail}`}>{contactEmail}</a> from the address you used.</li>
      </ul>
      <p>
        {isLegalReady()
          ? <a href="/privacy">Read the full privacy page</a>
          : <>Our full <a href="/privacy">privacy page is a draft</a> and isn’t in effect yet.</>}
      </p>
    </section>
  )
}
