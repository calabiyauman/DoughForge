'use client'

import { FormEvent, useState } from 'react'
import { authClient } from '@/lib/auth-client'
import { RESET_MINUTES } from '@/lib/passwordReset/resetLink'

const FAILED = 'We couldn’t send your request. Check your connection and try again.'

export function ForgotPasswordForm({ contactEmail }: { contactEmail: string }) {
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [asked, setAsked] = useState(false)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    try {
      const result = await authClient.requestPasswordReset({ email })
      if (result.error) setError(result.error.message || FAILED)
      else setAsked(true)
    } catch {
      setError(FAILED)
    }
    setPending(false)
  }

  if (asked) {
    return (
      <div className="card" role="status">
        <h2>Check your email</h2>
        <p>If <strong>{email}</strong> has a DoughForge account, you’ll get an email with a link to choose a new password. The link works once and expires in {RESET_MINUTES} minutes.</p>
        <p>Nothing after a few minutes? Check your spam folder, or write to <a href={`mailto:${contactEmail}`}>{contactEmail}</a>.</p>
        <small><a href="/sign-in">Back to sign in</a></small>
      </div>
    )
  }

  return (
    <>
      <p>Enter your account’s email and we’ll send you a link to choose a new password.</p>
      <form onSubmit={onSubmit}>
        <label htmlFor="forgot-password-email">Email<input id="forgot-password-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
        {error ? <p className="error" role="alert">{error}</p> : null}
        <button type="submit" disabled={pending}>{pending ? 'Sending…' : 'Send reset link'}</button>
        <small>Remembered it? <a href="/sign-in">Sign in</a></small>
      </form>
    </>
  )
}
