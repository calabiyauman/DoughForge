'use client'

import { FormEvent, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AppChrome } from '@/components/brand/AppChrome'
import { workspaceStyles } from '@/components/workspace/workspace.css'
import { authClient } from '@/lib/auth-client'

export default function SignUpPage() {
  const router = useRouter()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    const result = await authClient.signUp.email({ name, email, password })
    setPending(false)
    if (result.error) {
      setError(result.error.message || 'Account creation failed. Confirm the workspace is configured.')
      return
    }
    router.push('/workspace/onboarding')
    router.refresh()
  }

  return (
    <AppChrome className="ws auth" styles={workspaceStyles} footerNote="Existing browser demo records are never uploaded.">
      <main id="main-content">
        <h1>Create a bakery account</h1>
        <p>The first account becomes the bakery owner. Existing browser demo records are never uploaded.</p>
        <form onSubmit={onSubmit}>
          <label htmlFor="sign-up-name">Name<input id="sign-up-name" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} required /></label>
          <label htmlFor="sign-up-email">Email<input id="sign-up-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
          <label htmlFor="sign-up-password">Password<input id="sign-up-password" type="password" autoComplete="new-password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
          {error ? <p className="error" role="alert">{error}</p> : null}
          <button type="submit" disabled={pending}>{pending ? 'Creating…' : 'Create account'}</button>
          <small>Already registered? <a href="/sign-in">Sign in</a></small>
        </form>
      </main>
    </AppChrome>
  )
}
