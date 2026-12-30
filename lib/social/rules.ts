export const MAX_POST_LENGTH = 5_000
export const INBOX_PAGE = 25
export const REPLY_WINDOW = 24 * 60 * 60 * 1000
export const SCHEDULE_MIN = 10 * 60 * 1000
export const SCHEDULE_MAX = 30 * 24 * 60 * 60 * 1000
export const FACEBOOK_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif']

export type InboxChannel = 'messenger' | 'instagram'

export const channelName = (channel: InboxChannel) => channel === 'instagram' ? 'Instagram' : 'Messenger'

export function replyProblem(channel: InboxChannel, text: string): string {
  if (!text.trim()) return 'Write a reply first.'
  if (channel === 'instagram') return new TextEncoder().encode(text).length > 1_000 ? 'Instagram replies can be up to 1,000 characters. Shorten this reply.' : ''
  return text.length > 2_000 ? 'Messenger replies can be up to 2,000 characters. Shorten this reply.' : ''
}

export function paymentLinkOf(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) return ''
  if (trimmed.length > 500) return null
  try {
    const url = new URL(trimmed)
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null
  } catch {
    return null
  }
}

export const postLink = (postId: string) => `https://www.facebook.com/${postId}`

export interface PostView {
  id: string
  message: string
  photoId: string
  url: string
  scheduledFor: string | null
  createdAt: string
  stats?: { reactions: number | null; comments: number | null; shares: number | null; published: boolean } | null
}

export interface EngagementView {
  followers: number | null
  likes: number | null
  posts: PostView[]
}

export interface ConversationView {
  id: string
  channel: InboxChannel
  name: string
  lastText: string
  lastAt: string
  replyUntil: string
  unread: boolean
  manual: boolean
  requestId: string
  paymentLink: string
}

export interface MessageView {
  id: string
  from: 'customer' | 'bakery'
  text: string
  at: string
}
