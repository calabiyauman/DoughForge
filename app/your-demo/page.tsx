import type { Metadata } from 'next'
import { YourDemo } from '@/app/your-demo/YourDemo'
import { AppChrome } from '@/components/brand/AppChrome'
import { workspaceStyles } from '@/components/workspace/workspace.css'
import { EARLY_ACCESS_CONTACT } from '@/lib/earlyAccess/contact'

export const metadata: Metadata = {
  title: 'Your demo | DoughForge',
  description: 'See, change or cancel your DoughForge demo.',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

// Page views aren't counted here, so nothing on this page reads its address except the demo.
export default function YourDemoPage() {
  return (
    <AppChrome className="ws auth" styles={workspaceStyles} footerNote="">
      <main id="main-content">
        <h1>Your demo</h1>
        <YourDemo contactEmail={EARLY_ACCESS_CONTACT.contactEmail} />
      </main>
    </AppChrome>
  )
}
