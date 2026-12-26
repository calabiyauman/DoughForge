import { Suspense } from 'react'
import { AppChrome } from '@/components/brand/AppChrome'
import { SignInForm } from '@/app/sign-in/SignInForm'
import { workspaceStyles } from '@/components/workspace/workspace.css'

export const metadata = {
  title: 'Sign in | DoughForge',
  description: 'Sign in to the authenticated bakery workspace.',
}

export default function SignInPage() {
  return (
    <Suspense fallback={(
      <AppChrome className="ws auth" styles={workspaceStyles}>
        <main id="main-content"><p>Loading sign-in…</p></main>
      </AppChrome>
    )}>
      <SignInForm />
    </Suspense>
  )
}
