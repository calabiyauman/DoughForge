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
    <div className="facebook-continue">
      <button type="button" className="facebook-login" disabled={pending} onClick={start}>
        {/* Official Facebook mark from Meta's brand pack. Size it; do not recolor or redraw it. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/facebook-login/facebook-logo.png" alt="" width={22} height={22} />
        {pending ? 'Opening Facebook…' : label}
      </button>
      {error ? <p className="error" role="alert">{error}</p> : null}
    </div>
  )
}
