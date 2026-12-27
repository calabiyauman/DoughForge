import type { Metadata } from 'next'
import { UnsubscribeForm } from '@/app/unsubscribe/UnsubscribeForm'
import { AppChrome } from '@/components/brand/AppChrome'
import { workspaceStyles } from '@/components/workspace/workspace.css'
import { EARLY_ACCESS_CONTACT } from '@/lib/earlyAccess/contact'

export const metadata: Metadata = {
  title: 'Unsubscribe | DoughForge',
  description: 'Stop DoughForge marketing emails.',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

// Page views aren't counted here, so nothing on this page reads its address except the form.
export default function UnsubscribePage() {
  return (
    <AppChrome className="ws auth" styles={workspaceStyles} footerNote="">
      <main id="main-content">
        <h1>Unsubscribe</h1>
        <UnsubscribeForm contactEmail={EARLY_ACCESS_CONTACT.contactEmail} />
      </main>
    </AppChrome>
  )
}
