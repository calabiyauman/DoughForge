import type { Metadata } from 'next'
import { ForgotPasswordForm } from '@/app/forgot-password/ForgotPasswordForm'
import { AppChrome } from '@/components/brand/AppChrome'
import { workspaceStyles } from '@/components/workspace/workspace.css'
import { LEGAL } from '@/lib/legal'
import { passwordResetConfig } from '@/lib/passwordReset/config'
import { isWorkspaceConfigured } from '@/lib/workspace/config'

// Reads the settings on each visit, not when the site is built.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Forgot password | DoughForge',
  description: 'Get a link to choose a new DoughForge password.',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

export default function ForgotPasswordPage() {
  const open = isWorkspaceConfigured() && passwordResetConfig() !== null
  return (
    <AppChrome className="ws auth" styles={workspaceStyles} footerNote="">
      <main id="main-content">
        <h1>Forgot your password?</h1>
        {open ? <ForgotPasswordForm contactEmail={LEGAL.contactEmail} /> : (
          <div className="card">
            <p>Password reset isn’t available right now, so we can’t send you a link. Write to <a href={`mailto:${LEGAL.contactEmail}`}>{LEGAL.contactEmail}</a> for help with your account.</p>
            <small><a href="/sign-in">Back to sign in</a></small>
          </div>
        )}
      </main>
    </AppChrome>
  )
}
