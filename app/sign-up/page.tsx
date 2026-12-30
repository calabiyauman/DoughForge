import { SignUpForm } from '@/app/sign-up/SignUpForm'
import { AppChrome } from '@/components/brand/AppChrome'
import { workspaceStyles } from '@/components/workspace/workspace.css'
import { isInviteOnly } from '@/lib/admin/invites'
import { openEarlyAccess } from '@/lib/earlyAccess/gate'
import { facebookLoginEnabled } from '@/lib/facebookLogin/config'

// Read when the site is built, like the early access form these settings point people to.
export default function SignUpPage() {
  return (
    <AppChrome className="ws auth" styles={workspaceStyles} footerNote="">
      <main id="main-content">
        <SignUpForm inviteOnly={isInviteOnly()} earlyAccessOpen={openEarlyAccess() !== null} facebookLogin={facebookLoginEnabled()} />
      </main>
    </AppChrome>
  )
}
