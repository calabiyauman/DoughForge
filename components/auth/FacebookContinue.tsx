'use client'

import { useState } from 'react'
import { authClient } from '@/lib/auth-client'

export function FacebookContinue({ invite, next = '/workspace', label = 'Continue with Facebook' }: {
  invite?: string | null; next?: string; label?: string
}) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function start() {
    setPending(true)
    setError('')
    const callbackURL = `/facebook/continue?next=${encodeURIComponent(next)}`
    const result = await authClient.signIn.social({
      provider: 'facebook',
      callbackURL,
      errorCallbackURL: '/sign-in',
      ...(invite && { additionalData: { invite } }),
    })
    if (result.error) {
      setPending(false)
      setError(result.error.message || 'Facebook sign-in isn’t available right now.')
    }
  }

  return (
    <>
      <button type="button" className="secondary" disabled={pending} onClick={start}>{pending ? 'Opening Facebook…' : label}</button>
      {error ? <p className="error" role="alert">{error}</p> : null}
    </>
  )
}
