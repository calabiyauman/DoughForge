'use client'

import { FormEvent, useEffect, useState } from 'react'
import { authClient } from '@/lib/auth-client'
import { resetTokenFromHash } from '@/lib/passwordReset/resetLink'

type Stage = 'loading' | 'form' | 'bad-link' | 'done'

const FAILED = 'We couldn’t change your password. Check your connection and try again.'

export function ResetPasswordForm() {
  const [stage, setStage] = useState<Stage>('loading')
  const [token, setToken] = useState('')
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  useEffect(() => {
    // Takes the token out of the address bar and history once it's read. Also runs when
    // someone opens another link in this tab, which doesn't reload the page.
    function readLink() {
      const found = resetTokenFromHash(window.location.hash)
      if (found) {
        setToken(found)
        setPassword('')
        setRepeat('')
        setError('')
        setStage('form')
        window.history.replaceState(window.history.state, '', window.location.pathname)
      } else {
        setStage((stage) => stage === 'loading' ? 'bad-link' : stage)
      }
    }
    readLink()
    window.addEventListener('hashchange', readLink)
    return () => window.removeEventListener('hashchange', readLink)
  }, [])

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (password !== repeat) {
      setError('The two passwords don’t match.')
      return
    }
    setPending(true)
    setError('')
    try {
      const result = await authClient.resetPassword({ newPassword: password, token })
      if (!result.error) setStage('done')
      else if (result.error.code === 'INVALID_TOKEN' || result.error.code === 'USER_NOT_FOUND') setStage('bad-link')
      else setError(result.error.message || FAILED)
    } catch {
      setError(FAILED)
    }
    setPending(false)
  }

  switch (stage) {
    case 'loading': return <p>Checking your link…</p>
    case 'bad-link': return (
      <div className="card" role="alert">
        <h2>This link doesn’t work</h2>
        <p>It may have expired or already been used, or part of it may be missing. Nothing was changed just now.</p>
        <p><a href="/forgot-password">Ask for a new link</a></p>
      </div>
    )
    case 'done': return (
      <div className="card" role="status">
        <h2>Your password is changed</h2>
        <p>We signed your account out on every device. Sign in with your new password.</p>
        <p><a className="btn" style={{ color: 'white' }} href="/sign-in">Sign in</a></p>
      </div>
    )
    case 'form': return (
      <>
        <p>Use at least 8 characters. Changing it signs your account out on every device.</p>
        <form onSubmit={onSubmit}>
          <label htmlFor="reset-password-new">New password<input id="reset-password-new" type="password" autoComplete="new-password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
          <label htmlFor="reset-password-repeat">New password again<input id="reset-password-repeat" type="password" autoComplete="new-password" minLength={8} value={repeat} onChange={(event) => setRepeat(event.target.value)} required /></label>
          {error ? <p className="error" role="alert">{error}</p> : null}
          <button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Change password'}</button>
        </form>
      </>
    )
    default: {
      const exhaustive: never = stage
      return exhaustive
    }
  }
}
