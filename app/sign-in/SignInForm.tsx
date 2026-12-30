'use client'

import { FormEvent, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { FacebookContinue } from '@/components/auth/FacebookContinue'
import { AppChrome } from '@/components/brand/AppChrome'
import { workspaceStyles } from '@/components/workspace/workspace.css'
import { authClient } from '@/lib/auth-client'
import { safeNextPath } from '@/lib/safeNextPath'

function facebookError(code: string | null): string {
  switch (code) {
    case 'account_not_linked':
      return 'This Facebook account isn’t linked yet. Sign in with email and password, then connect Facebook from Your account.'
    case 'INVITE_REQUIRED':
      return 'An invite is required to create an account.'
    case 'email_not_found':
      return 'Facebook didn’t share an email address.'
    case 'access_denied':
      return 'Facebook sign-in was cancelled.'
    case null:
    case '':
      return ''
    default:
      return 'Facebook didn’t finish signing you in. Try again.'
  }
}

export function SignInForm({ inviteOnly, earlyAccessOpen, facebookLogin = false }: {
  inviteOnly: boolean; earlyAccessOpen: boolean; facebookLogin?: boolean
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(facebookError(searchParams?.get('error') ?? null))
  const [pending, setPending] = useState(false)
  const next = safeNextPath(searchParams?.get('next') ?? null)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    const result = await authClient.signIn.email({ email, password })
    setPending(false)
    if (result.error) {
      setError(result.error.message || 'We couldn’t sign you in. Check your email and password, or try again later.')
      return
    }
    router.push(safeNextPath(searchParams.get('next')))
    router.refresh()
  }

  return (
    <AppChrome className="ws auth" styles={workspaceStyles} footerNote="">
      <main id="main-content">
        <h1>Sign in</h1>
        <p>Pick up where you left off with your products, campaign drafts and orders.</p>
        <form onSubmit={onSubmit}>
          <label htmlFor="sign-in-email">Email<input id="sign-in-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
          <label htmlFor="sign-in-password">Password<input id="sign-in-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
          {error ? <p className="error" role="alert">{error}</p> : null}
          <button type="submit" disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</button>
          {facebookLogin ? <FacebookContinue next={next} /> : null}
          <small><a href="/forgot-password">Forgot password?</a></small>
          {!inviteOnly ? <small>Need an account? <a href="/sign-up">Create one</a></small>
            : earlyAccessOpen ? <small>New accounts are by invitation for now. <a href="/#early-access">Request early access</a></small>
              : <small>New accounts are by invitation for now. If you have an invite link, open it to sign up.</small>}
        </form>
      </main>
    </AppChrome>
  )
}
