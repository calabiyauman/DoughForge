import { DEMO_RETENTION_MONTHS } from '@/lib/demoBooking/types'
import type { EarlyAccessContact } from '@/lib/earlyAccess/contact'
import { RETENTION_MONTHS } from '@/lib/earlyAccess/types'
import { isLegalReady } from '@/lib/legal'

// Describes what the form, demo booking and lib/earlyAccess do. Change them together.
export function EarlyAccessNotice({ contact: { operatorName, contactEmail }, className }: { contact: EarlyAccessContact; className?: string }) {
  return (
    <details className={className}>
      <summary>How we use your details</summary>
      <ul>
        <li><strong>Who collects them:</strong> {operatorName}.</li>
        <li><strong>What we collect:</strong> your email, and your name and bakery name if you add them. If you book a demo, also the time, your time zone and, for a phone call, your number. To limit spam, we keep scrambled codes made from your IP and email addresses for up to a day.</li>
        <li><strong>Why:</strong> to confirm you’re on the list, and to contact you about early access and any demo you ask for.</li>
        <li><strong>Marketing:</strong> only if you tick the box. To stop it, use the unsubscribe link in any marketing email or email us.</li>
        <li><strong>How long:</strong> we delete your early access details after {RETENTION_MONTHS} months and your demo details {DEMO_RETENTION_MONTHS} months after the demo. If you unsubscribe, we keep a scrambled code of your email so we don’t send you marketing again.</li>
        <li><strong>To be removed sooner:</strong> email <a href={`mailto:${contactEmail}`}>{contactEmail}</a> from the address you used.</li>
      </ul>
      <p>
        {isLegalReady()
          ? <a href="/privacy">Read the full privacy page</a>
          : <>Our full <a href="/privacy">privacy page is a draft</a> and isn’t in effect yet.</>}
      </p>
    </details>
  )
}
