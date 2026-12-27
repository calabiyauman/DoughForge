import type { Metadata } from 'next'
import { BookDemo } from '@/app/book-a-demo/BookDemo'
import { AppChrome } from '@/components/brand/AppChrome'
import { workspaceStyles } from '@/components/workspace/workspace.css'
import { EARLY_ACCESS_CONTACT } from '@/lib/earlyAccess/contact'

export const metadata: Metadata = {
  title: 'Book a demo | DoughForge',
  description: 'Pick a time for your DoughForge demo.',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

// Opened from the link in the early access email. Page views aren't counted here, so nothing on
// this page reads its address except the booking.
export default function BookDemoPage() {
  return (
    <AppChrome className="ws auth" styles={workspaceStyles} footerNote="">
      <main id="main-content">
        <h1>Book a demo</h1>
        <BookDemo contactEmail={EARLY_ACCESS_CONTACT.contactEmail} />
      </main>
    </AppChrome>
  )
}
