import type { RequestStatus } from '@/lib/workspace/types'

// Each email belongs to the order status it announces.
export const EMAIL_KINDS = ['confirmed', 'ready'] as const
export type EmailKind = (typeof EMAIL_KINDS)[number]
export type PickupReminderKind = 'pickup_reminder_before' | 'pickup_reminder_day'
export type StoredEmailKind = EmailKind | PickupReminderKind

export function emailKind(status: RequestStatus): EmailKind | null {
  return EMAIL_KINDS.find(kind => kind === status) ?? null
}

// queued: nothing has left DoughForge yet. sending: the provider may have it.
// sent: the provider accepted it, which is not proof of delivery.
export type EmailState = 'queued' | 'sending' | 'sent' | 'failed' | 'unknown'
export type EmailFailure = 'settings' | 'rejected' | 'busy' | 'daily-limit' | 'recipient-limit' | 'interrupted'

// One per order and kind. Never add the recipient, subject or body.
export type OrderEmailRecord = {
  _id: string
  bakeryId: string
  orderId: string
  kind: StoredEmailKind
  state: EmailState
  failure: EmailFailure | null
  // Goes up with every try, so an older try can't overwrite a newer one.
  attempt: number
  // Goes up only after a definite failure. Retrying an unknown result keeps the
  // provider's idempotency key, so it can still recognise a duplicate.
  generation: number
  messageId: string | null
  userId: string
  createdAt: Date
  updatedAt: Date
}

// What a signed-in member sees before deciding. The fingerprint ties their
// choice to this exact recipient, subject and text.
export type EmailPreview =
  | { available: true; to: string; replyTo: string | null; subject: string; text: string; fingerprint: string }
  | { available: false; message: string }

export type EmailStatus = { state: EmailState; message: string }

const STALE_AFTER = 120_000

// A try that never finished, because the server stopped, for example.
export function settled({ state, failure, updatedAt }: OrderEmailRecord): Pick<OrderEmailRecord, 'state' | 'failure'> {
  if (Date.now() - updatedAt.getTime() > STALE_AFTER) {
    if (state === 'queued') return { state: 'failed', failure: 'interrupted' }
    if (state === 'sending') return { state: 'unknown', failure: null }
  }
  return { state, failure }
}

function failureMessage(failure: EmailFailure): string {
  switch (failure) {
    case 'settings': return 'Email not sent: the email service refused DoughForge’s account settings.'
    case 'rejected': return 'Email not sent: the email service didn’t accept this message.'
    case 'busy': return 'Email not sent: the email service is busy. Try again in a few minutes.'
    case 'daily-limit': return 'Email not sent: your bakery reached its limit for order emails today. It resets at midnight UTC.'
    case 'recipient-limit': return 'Email not sent: this recipient reached the daily automatic-email limit.'
    case 'interrupted': return 'Email not sent: sending was interrupted.'
    default: {
      const exhaustive: never = failure
      return exhaustive
    }
  }
}

export function emailStatus(state: EmailState, failure: EmailFailure | null = null): EmailStatus {
  switch (state) {
    case 'queued':
    case 'sending': return { state, message: 'This email is already being sent. Refresh in a minute to see the result.' }
    case 'sent': return { state, message: 'Email sent.' }
    case 'failed': return { state, message: failureMessage(failure ?? 'interrupted') }
    case 'unknown': return { state, message: 'This email may or may not have been sent. Sending it again could reach the customer twice.' }
    default: {
      const exhaustive: never = state
      return exhaustive
    }
  }
}
