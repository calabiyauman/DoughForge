import type { Metadata } from 'next'
import { ResetPasswordForm } from '@/app/reset-password/ResetPasswordForm'
import { AppChrome } from '@/components/brand/AppChrome'
import { workspaceStyles } from '@/components/workspace/workspace.css'

export const metadata: Metadata = {
  title: 'Choose a new password | DoughForge',
  description: 'Choose a new DoughForge password.',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

// Page views aren't counted here, so nothing on this page reads its address except the form.
export default function ResetPasswordPage() {
  return (
    <AppChrome className="ws auth" styles={workspaceStyles} footerNote="">
      <main id="main-content">
        <h1>Choose a new password</h1>
        <ResetPasswordForm />
      </main>
    </AppChrome>
  )
}
