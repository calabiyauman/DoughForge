'use client'

import { useState } from 'react'
import styles from '@/components/admin/admin.module.css'
import { useAdminAction } from '@/components/admin/useAdminAction'

type Choice = 'delete-request' | 'stop-marketing' | 'send-welcome'

function question(choice: Choice, email: string): string {
  switch (choice) {
    case 'send-welcome': return `Email ${email} to confirm they’re on the list? It includes a new link to book a demo.`
    case 'delete-request': return `Delete ${email}? This also deletes their demo history and any invite link. It can’t be undone.`
    case 'stop-marketing': return `Unsubscribe ${email} from marketing? They stay on the early access list. You can’t undo this here.`
    default: {
      const exhaustive: never = choice
      return exhaustive
    }
  }
}

function answer(choice: Choice): string {
  switch (choice) {
    case 'send-welcome': return 'Yes, send it'
    case 'delete-request': return 'Yes, delete'
    case 'stop-marketing': return 'Yes, unsubscribe'
    default: {
      const exhaustive: never = choice
      return exhaustive
    }
  }
}

export function EarlyAccessActions({ target, email, canStop, tried }: { target: string; email: string; canStop: boolean; tried: boolean }) {
  const sendLabel = tried ? 'Send again' : 'Send confirmation'
  const [choice, setChoice] = useState<Choice | null>(null)
  const { run, busy, error, message } = useAdminAction()
  return (
    <>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <p role="status" hidden={!message}>{message}</p>
      {choice ? <p>{question(choice, email)}</p> : null}
      <div className={styles.buttons}>
        {choice ? (
          <>
            <button type="button" disabled={busy} onClick={() => void run({ action: choice, target }).then(() => setChoice(null))}>{answer(choice)}</button>
            <button type="button" className="secondary" disabled={busy} onClick={() => setChoice(null)}>Go back</button>
          </>
        ) : (
          <>
            <button type="button" className="secondary" aria-label={`${sendLabel} to ${email}`} onClick={() => setChoice('send-welcome')}>{sendLabel}…</button>
            {canStop ? <button type="button" className="secondary" aria-label={`Unsubscribe ${email}`} onClick={() => setChoice('stop-marketing')}>Unsubscribe…</button> : null}
            <button type="button" className="secondary" aria-label={`Delete ${email}`} onClick={() => setChoice('delete-request')}>Delete…</button>
          </>
        )}
      </div>
    </>
  )
}
