import type { EmailFailure } from './types'

export type EmailMessage = {
  from: string
  to: string
  replyTo: string | null
  subject: string
  text: string
  html: string
  idempotencyKey: string
  // The content is base64.
  attachments?: { filename: string; content: string; contentType: string }[]
}
export type SendResult =
  | { state: 'sent'; messageId: string }
  | { state: 'failed'; failure: EmailFailure }
  | { state: 'unknown' }

export interface EmailProvider {
  // Reports "failed" only when the message definitely wasn't accepted. Never retries.
  send(message: EmailMessage): Promise<SendResult>
}

const SEND_TIMEOUT = 10_000

export function resendProvider(apiKey: string, request: typeof fetch = fetch, timeout = SEND_TIMEOUT): EmailProvider {
  return {
    async send({ from, to, replyTo, subject, text, html, idempotencyKey, attachments }) {
      try {
        const response = await request('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
          body: JSON.stringify({
            from, to: [to], subject, text, html, ...(replyTo && { reply_to: replyTo }),
            ...(attachments && { attachments: attachments.map(({ filename, content, contentType }) => ({ filename, content, content_type: contentType })) }),
          }),
          redirect: 'error',
          signal: AbortSignal.timeout(timeout),
        })
        if (response.ok) {
          const result = await response.json()
          return typeof result?.id === 'string' && result.id.length <= 200 ? { state: 'sent', messageId: result.id } : { state: 'unknown' }
        }
        if (response.status === 401 || response.status === 403) return { state: 'failed', failure: 'settings' }
        if (response.status === 429) return { state: 'failed', failure: 'busy' }
        // 408 and 409 can mean an earlier copy of this request is still being handled.
        if (response.status >= 400 && response.status < 500 && ![408, 409].includes(response.status)) return { state: 'failed', failure: 'rejected' }
        return { state: 'unknown' }
      } catch {
        // A timeout or dropped connection can happen after the provider took the message.
        return { state: 'unknown' }
      }
    },
  }
}
