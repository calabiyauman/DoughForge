import type { InboxChannel } from './rules'

// Public links that open a conversation in Messenger or Instagram. Safe for the browser.
export type ChatLink = { channel: InboxChannel; url: string }

export function chatLabel(channel: InboxChannel): string {
  switch (channel) {
    case 'messenger': return 'Chat on Messenger'
    case 'instagram': return 'Chat on Instagram'
    default: {
      const exhaustive: never = channel
      return exhaustive
    }
  }
}

// The sample shop and site open the demo inbox, never a real Page.
export const SAMPLE_CHAT: ChatLink[] = [{ channel: 'messenger', url: '/demo#inbox' }]
