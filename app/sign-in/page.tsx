import { Suspense } from 'react'
import { FirstPartyAnalyticsBeacon } from '@/components/analytics/FirstPartyAnalyticsBeacon'
import { AppChrome } from '@/components/brand/AppChrome'
import { SignInForm } from '@/app/sign-in/SignInForm'
import { workspaceStyles } from '@/components/workspace/workspace.css'
import { isInviteOnly } from '@/lib/admin/invites'
import { openEarlyAccess } from '@/lib/earlyAccess/gate'
import { facebookLoginEnabled } from '@/lib/facebookLogin/config'

export const metadata = {
  title: 'Sign in | DoughForge',
  description: 'Sign in to your DoughForge bakery workspace.',
}

export default function SignInPage() {
  return (
    <Suspense fallback={(
      <AppChrome className="ws auth" styles={workspaceStyles}>
        <main id="main-content"><p>Loading sign-in…</p></main>
      </AppChrome>
    )}>
      <FirstPartyAnalyticsBeacon path="/sign-in" surface="doughforge" />
      <SignInForm inviteOnly={isInviteOnly()} earlyAccessOpen={openEarlyAccess() !== null} facebookLogin={facebookLoginEnabled()} />
    </Suspense>
  )
}
