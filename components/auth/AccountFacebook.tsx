'use client'

import { useState } from 'react'
import { authClient } from '@/lib/auth-client'

export function AccountFacebook({ facebook, password, facebookLogin }: {
  facebook: boolean; password: boolean; facebookLogin: boolean
}) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')

  async function link() {
    setPending(true)
    setError('')
    const result = await authClient.linkSocial({
      provider: 'facebook',
      callbackURL: '/facebook/continue?next=/account',
      errorCallbackURL: '/account',
    })
    if (result.error) {
      setPending(false)
      setError(result.error.message || 'Facebook couldn’t be connected to this account.')
    }
  }

  async function unlink() {
    setPending(true)
    setError('')
    setStatus('')
    const accounts = await authClient.listAccounts()
    const found = accounts.data?.find(account => account.providerId === 'facebook')
    if (!found) {
      setPending(false)
      setError('Facebook isn’t linked to this account.')
      return
    }
    const result = await authClient.unlinkAccount({ accountId: found.id })
    setPending(false)
    if (result.error) {
      setError(result.error.message || 'Facebook couldn’t be unlinked.')
      return
    }
    setStatus('Facebook Login is unlinked.')
  }

  if (!facebookLogin && !facebook) return null

  return (
    <div className="card">
      <h2>Facebook Login</h2>
      {facebook ? <p>Connected</p> : null}
      {error ? <p className="error" role="alert">{error}</p> : null}
      {status ? <p className="ok" role="status">{status}</p> : null}
      {facebookLogin && !facebook ? <button type="button" disabled={pending} onClick={link}>{pending ? 'Opening Facebook…' : 'Connect Facebook Login'}</button> : null}
      {facebook && password ? <button type="button" className="secondary" disabled={pending} onClick={unlink}>{pending ? 'Unlinking…' : 'Unlink Facebook Login'}</button> : null}
    </div>
  )
}
