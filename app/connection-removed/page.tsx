import type { Metadata } from 'next'
import { AppChrome } from '@/components/brand/AppChrome'
import { workspaceStyles } from '@/components/workspace/workspace.css'
import { EARLY_ACCESS_CONTACT } from '@/lib/earlyAccess/contact'

export const metadata: Metadata = {
  title: 'Connection removed | DoughForge',
  description: 'The status of a request to remove a Facebook or Instagram connection.',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

export default function ConnectionRemovedPage({ searchParams }: { searchParams: { code?: string | string[] } }) {
  const code = typeof searchParams.code === 'string' && /^[a-f0-9]{16}$/.test(searchParams.code) ? searchParams.code : ''
  return (
    <AppChrome className="ws auth" styles={workspaceStyles} footerNote="">
      <main id="main-content">
        <h1>Connection removed</h1>
        <p>We received your request and deleted any Facebook or Instagram connection for that account, including its access keys, the copy of your details saved with it, and any Facebook post history and inbox messages stored in DoughForge.</p>
        {code ? <p>Confirmation code: <strong>{code}</strong></p> : null}
        <p>Business details you chose to save in your bakery stay there. You can clear them in Business details, or email <a href={`mailto:${EARLY_ACCESS_CONTACT.contactEmail}`}>{EARLY_ACCESS_CONTACT.contactEmail}</a> and we’ll delete them for you.</p>
        <p><a href="/data-deletion">Read more about deleting your data</a></p>
      </main>
    </AppChrome>
  )
}
