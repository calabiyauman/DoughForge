'use client'

import { FormEvent, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { AppChrome } from '@/components/brand/AppChrome'
import { workspaceStyles } from '@/components/workspace/workspace.css'
import { authClient } from '@/lib/auth-client'

export function SignInForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    const result = await authClient.signIn.email({ email, password })
    setPending(false)
    if (result.error) {
      setError(result.error.message || 'Sign-in failed. Check the workspace configuration and your password.')
      return
    }
    router.push(searchParams.get('next') || '/workspace')
    router.refresh()
  }

  return (
    <AppChrome className="ws auth" styles={workspaceStyles} footerNote="Public studio demo stays available without an account.">
      <main id="main-content">
        <h1>Sign in</h1>
        <p>Open the authenticated bakery workspace. The public studio demo stays available without an account.</p>
        <form onSubmit={onSubmit}>
          <label htmlFor="sign-in-email">Email<input id="sign-in-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
          <label htmlFor="sign-in-password">Password<input id="sign-in-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
          {error ? <p className="error" role="alert">{error}</p> : null}
          <button type="submit" disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</button>
          <small>Need an account? <a href="/sign-up">Create one</a></small>
        </form>
      </main>
    </AppChrome>
  )
}
