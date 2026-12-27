// Safe for the browser: no server imports here.

export const FOLDERS = ['inbox', 'sent', 'archive', 'spam', 'trash'] as const
export type Folder = (typeof FOLDERS)[number]
export const FOLDER_NAMES: Record<Folder, string> = { inbox: 'Inbox', sent: 'Sent', archive: 'Archive', spam: 'Spam', trash: 'Trash' }

export const THREAD_ACTIONS = ['read', 'unread', 'inbox', 'archive', 'spam', 'trash'] as const
export type ThreadAction = (typeof THREAD_ACTIONS)[number]

export const MAX_RECIPIENTS = 10
export const MAX_SUBJECT = 200
export const MAX_BODY = 20_000
export const MAX_SEARCH = 256

export type InboxFailure =
  | 'bad-key' | 'no-inbox' | 'not-found' | 'daily-limit' | 'monthly-limit' | 'busy' | 'rejected' | 'too-large' | 'unavailable'
  // Our own checks, before Resend is asked to send anything.
  | 'own-limit' | 'no-record'

export interface ThreadRow {
  id: string
  subject: string
  from: string
  to: string[]
  emailCount: number
  hasAttachment: boolean
  read: boolean
  receivedAt: string
}
export interface ThreadList { unread: number; threads: ThreadRow[]; hasMore: boolean }

export interface InboxMessage {
  id: string
  direction: 'inbound' | 'outbound'
  from: string
  to: string[]
  cc: string[]
  // Where Resend sends a reply to this message.
  replyTo: string[]
  // True when replies go somewhere other than the sender.
  replyDiffers: boolean
  text: string
  fromHtml: boolean
  shortened: boolean
  attachments: Array<{ name: string; size: number | null }>
  receivedAt: string
}
export interface ThreadState { folder: Folder; read: boolean }
export interface Thread extends ThreadState { id: string; subject: string; messages: InboxMessage[]; hasMore: boolean }

export type SendState = 'sent' | 'failed' | 'unknown'
// An unknown result with a failure is a retry that failed after a first try that may have worked.
export interface SendOutcome { state: SendState; failure: InboxFailure | null }
export interface SendReply extends SendOutcome { message: string }

export function failureMessage(failure: InboxFailure): string {
  switch (failure) {
    case 'bad-key': return 'Resend refused the key. Check that ADMIN_INBOX_API_KEY is a full-access key from the right Resend account.'
    case 'no-inbox': return 'Resend has no inbox for this address. Check ADMIN_INBOX_ADDRESS, or create the inbox in Resend.'
    case 'not-found': return 'That conversation isn’t in this inbox any more.'
    case 'daily-limit': return 'Your Resend plan’s daily email limit has been reached. Try again tomorrow.'
    case 'monthly-limit': return 'Your Resend plan’s monthly email limit has been reached.'
    case 'busy': return 'Resend is limiting requests. Wait a minute and try again. If it keeps happening, your daily limit may be used up.'
    case 'rejected': return 'Resend didn’t accept that request. Check what you entered.'
    case 'too-large': return 'This is too large to show here. Open it in the Resend dashboard.'
    case 'unavailable': return 'Resend isn’t responding properly right now. Try again in a few minutes.'
    case 'own-limit': return 'DoughForge’s own sending limit has been reached. It stops a mistake from using up your plan. Try again later.'
    case 'no-record': return 'DoughForge couldn’t record this send in its database, so it didn’t send it.'
    default: {
      const exhaustive: never = failure
      return exhaustive
    }
  }
}

export const CHECK_SENT = 'We can’t tell whether this was sent. Check the Sent folder before you try again.'

export function sendMessage({ state, failure }: SendOutcome): string {
  switch (state) {
    case 'sent': return 'Sent. Resend accepted your email. That doesn’t prove it was delivered.'
    case 'failed': return `Not sent. ${failureMessage(failure ?? 'unavailable')}`
    case 'unknown': return failure ? `This try didn’t go through. ${failureMessage(failure)} The earlier try may still have been sent, so check the Sent folder.` : CHECK_SENT
    default: {
      const exhaustive: never = state
      return exhaustive
    }
  }
}
