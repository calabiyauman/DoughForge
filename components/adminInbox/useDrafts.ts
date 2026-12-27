import { useEffect, useRef, useState } from 'react'
import { CHECK_SENT, type SendReply } from '@/lib/adminInbox/types'
import { inboxRequest, InboxRequestError } from './inboxRequest'

export interface Draft {
  to: string
  subject: string
  text: string
  // Kept only after an unknown result, so trying the same email again can't send a second copy.
  sendId: string | null
  status: 'writing' | 'sending' | 'unknown'
  notice: string
}
export type DraftText = Pick<Draft, 'to' | 'subject' | 'text'>
export type SendTarget = { kind: 'new' } | { kind: 'reply'; threadId: string; emailId: string }

const EMPTY: Draft = { to: '', subject: '', text: '', sendId: null, status: 'writing', notice: '' }

// Unsent emails live in this page only. Moving between conversations keeps them; closing the page doesn't.
export function useDrafts(onSent: (message: string) => void) {
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const sending = useRef(new Set<string>())
  const unsent = Object.values(drafts).some(({ text, subject, to }) => text || subject || to)

  useEffect(() => {
    if (!unsent) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsent])

  const change = (key: string, values: Partial<Draft>) =>
    setDrafts((current) => ({ ...current, [key]: { ...EMPTY, ...current[key], ...values } }))

  return {
    draft: (key: string): Draft => drafts[key] ?? EMPTY,
    // Changed text is a different email, so it gets a new ID. The warning stays until the next try.
    edit: (key: string, values: Partial<DraftText>) => change(key, { ...values, sendId: null }),
    discard: (key: string) => setDrafts(({ [key]: _gone, ...rest }) => rest),
    async send(key: string, target: SendTarget) {
      if (sending.current.has(key)) return
      sending.current.add(key)
      const { to, subject, text, sendId: earlier } = drafts[key] ?? EMPTY
      const sendId = earlier ?? crypto.randomUUID()
      change(key, { status: 'sending', notice: '' })
      try {
        const { state, message } = await inboxRequest<SendReply>('/send', {
          method: 'POST',
          body: { ...target, sendId, retry: earlier !== null, text, ...(target.kind === 'new' && { to, subject }) },
        })
        switch (state) {
          case 'sent':
            setDrafts(({ [key]: _gone, ...rest }) => rest)
            onSent(message)
            break
          case 'failed':
            change(key, { status: 'writing', sendId: null, notice: message })
            break
          case 'unknown':
            change(key, { status: 'unknown', sendId, notice: message })
            break
          default: {
            const exhaustive: never = state
            throw exhaustive
          }
        }
      } catch (error) {
        // Without an answer, the email may have gone out. A clear refusal means this try didn't send it.
        const refused = error instanceof InboxRequestError && error.code !== '' && error.code !== 'internal'
        if (refused && earlier === null) change(key, { status: 'writing', sendId: null, notice: `Not sent. ${error.message}` })
        else change(key, { status: 'unknown', sendId, notice: refused ? `This try didn’t go through. ${error.message} ${CHECK_SENT}` : CHECK_SENT })
      } finally {
        sending.current.delete(key)
      }
    },
  }
}
