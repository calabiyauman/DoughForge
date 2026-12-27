'use client'

import { FormEvent, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { hasInviteHash, INVITE_HEADER, inviteFromHash } from '@/lib/admin/inviteLink'
import { authClient } from '@/lib/auth-client'

// What someone sees when they can't create an account: why, and what they can do instead.
export function ByInvitation({ problem, earlyAccessOpen }: { problem: string; earlyAccessOpen: boolean }) {
  const reason = useRef<HTMLParagraphElement>(null)
  // The form they were using is gone, so take the keyboard and screen reader to the reason.
  useEffect(() => { if (problem) reason.current?.focus() }, [problem])

  return (
    <>
      <h1>Accounts are by invitation</h1>
      {problem ? <p ref={reason} tabIndex={-1} className="error" role="alert">{problem}</p> : null}
      <div className="card">
        <p>To create an account, open the invite link we sent you.</p>
        {earlyAccessOpen ? (
          <>
            <p>No invite, or one that doesn’t work? Ask for early access and we’ll write to you when there’s a place. Joining the list doesn’t create an account.</p>
            <a className="btn" href="/#early-access">Request early access</a>
          </>
        ) : <p>We aren’t taking new requests yet. If your link doesn’t work, ask the person who sent it for a new one.</p>}
        <p>Already have an account? <a href="/sign-in">Sign in</a></p>
      </div>
    </>
  )
}

export function SignUpForm({ inviteOnly, earlyAccessOpen }: { inviteOnly: boolean; earlyAccessOpen: boolean }) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [registered, setRegistered] = useState(false)
  const [pending, setPending] = useState(false)
  // Why the server turned down an invite link, or a sign-up without one.
  const [refused, setRefused] = useState('')
  // Null until the browser has looked at the address. The server never sees the part after "#".
  const [link, setLink] = useState<{ invite: string | null; problem: string } | null>(null)

  useEffect(() => {
    const read = () => {
      const { hash } = window.location
      const invite = inviteFromHash(hash)
      setError('')
      setRefused('')
      setLink({ invite, problem: !invite && hasInviteHash(hash) ? 'This invite link isn’t complete. Copy the whole link and open it again.' : '' })
    }
    read()
    // Opening an invite link while already on this page changes only the part after "#".
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [])

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    const invite = link?.invite
    const result = await authClient.signUp.email({
      name, email, password, ...(invite && { fetchOptions: { headers: { [INVITE_HEADER]: invite } } }),
    })
    setPending(false)
    // Only adds help to an answer that already says the email is taken.
    setRegistered(result.error?.code?.startsWith('USER_ALREADY_EXISTS') ?? false)
    if (result.error) {
      const message = result.error.message || 'We couldn’t create your account. Please try again later.'
      if (result.error.code === 'INVITE_REQUIRED') setRefused(message)
      else setError(message)
      return
    }
    router.push('/workspace/onboarding')
    router.refresh()
  }

  if (refused || (inviteOnly && link && !link.invite)) {
    return <ByInvitation problem={refused || (link?.problem ?? '')} earlyAccessOpen={earlyAccessOpen} />
  }
  return (
    <>
      <h1>Create a bakery account</h1>
      <p>Set up your bakery as its owner. Anything you made in the demo won’t carry over.</p>
      {inviteOnly && link?.invite ? <p role="status">Your invite link is ready. It works once, for one account.</p> : null}
      {inviteOnly && !link ? <p role="status">Checking your invite link…</p> : (
        <form onSubmit={onSubmit}>
          <label htmlFor="sign-up-name">Name<input id="sign-up-name" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} required /></label>
          <label htmlFor="sign-up-email">Email<input id="sign-up-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
          <label htmlFor="sign-up-password">Password<input id="sign-up-password" type="password" autoComplete="new-password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
          {error ? <p className="error" role="alert">{error}</p> : null}
          {registered ? <p>Is this your account? <a href="/sign-in">Sign in</a> or <a href="/forgot-password">reset your password</a>.</p> : null}
          <button type="submit" disabled={pending}>{pending ? 'Creating…' : 'Create account'}</button>
          <small>Already registered? <a href="/sign-in">Sign in</a></small>
        </form>
      )}
    </>
  )
}
