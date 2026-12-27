'use client'

import { useRef, useState, type FormEvent } from 'react'
import type { RolloutStatus } from '@/lib/admin/invites'
import styles from './admin.module.css'
import { useAdminAction, type AdminRequest } from './useAdminAction'

function InviteLink({ link }: { link: string }) {
  const [copied, setCopied] = useState('')
  const field = useRef<HTMLInputElement>(null)

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied('Copied.')
    } catch {
      field.current?.select()
      setCopied('Press Ctrl+C or Cmd+C to copy.')
    }
  }

  return (
    <div className={styles.search}>
      <label>Invite link<input ref={field} className={styles.link} readOnly value={link} onFocus={event => event.target.select()} /></label>
      <button type="button" onClick={() => void copy()}>Copy link</button>
      <span role="status">{copied}</span>
      <p className={styles.linkNote}>Anyone with this link can use it once. Send it only to the person you’re inviting.</p>
    </div>
  )
}

export function InviteForm() {
  const { run, busy, error, message } = useAdminAction()
  const [link, setLink] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const answers = new FormData(form)
    const answer = (name: string) => String(answers.get(name))
    setLink('')
    const result = await run({ action: 'invite-person', name: answer('name'), bakeryName: answer('bakeryName'), email: answer('email') })
    if (!result?.link) return
    setLink(result.link)
    form.reset()
  }

  return (
    <section className={`card ${styles.section}`}>
      <h2>Invite someone</h2>
      <p>They don’t need to ask for early access first.</p>
      <form className={styles.form} onSubmit={submit}>
        <label>Name<input name="name" required maxLength={80} autoComplete="off" /></label>
        <label>Bakery<input name="bakeryName" required maxLength={120} autoComplete="off" /></label>
        <label>Email<input name="email" type="email" required maxLength={254} autoComplete="off" /></label>
        {error ? <p className="error" role="alert">{error}</p> : null}
        <p role="status" hidden={!message}>{message}</p>
        <div className={styles.buttons}><button type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create invite link'}</button></div>
      </form>
      {link ? <InviteLink key={link} link={link} /> : null}
    </section>
  )
}

export function RolloutActions({ requestKey, bakeryName, status, direct }: { requestKey: string; bakeryName: string; status: RolloutStatus; direct: boolean }) {
  const { run, busy, error, message } = useAdminAction()
  const [link, setLink] = useState('')

  async function choose(action: AdminRequest['action']) {
    const result = await run({ action, target: requestKey })
    if (result) setLink(result.link ?? '')
  }

  if (status === 'joined' && !direct) return null
  return (
    <>
      <div className={styles.buttons}>
        {status === 'joined' ? null : (
          <button type="button" className={status === 'new' ? undefined : 'secondary'} disabled={busy} aria-label={`${status === 'invited' ? 'Replace the' : 'Create an'} invite link for ${bakeryName}`} onClick={() => void choose('create-invite')}>
            {status === 'invited' ? 'Replace invite link' : 'Create invite link'}
          </button>
        )}
        {direct ? (
          <button type="button" className="secondary" disabled={busy} aria-label={`Remove the invite for ${bakeryName}`} onClick={() => {
            const effect = status === 'joined' ? 'Their account isn’t affected.' : 'Their link will stop working.'
            if (window.confirm(`Remove this person’s details from the list? ${effect}`)) void choose('remove-invite')
          }}>Remove</button>
        ) : status === 'new'
          ? <button type="button" className="secondary" disabled={busy} aria-label={`Decline ${bakeryName}`} onClick={() => void choose('decline-request')}>Decline</button>
          : <button type="button" className="secondary" disabled={busy} aria-label={`Set ${bakeryName} back to new`} onClick={() => void choose('reopen-request')}>Set back to new</button>}
      </div>
      <p role="status" hidden={!message}>{message}</p>
      {error ? <p className="error" role="alert">{error}</p> : null}
      {link ? <InviteLink key={link} link={link} /> : null}
    </>
  )
}
