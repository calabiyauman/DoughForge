'use client'

import { usePathname } from 'next/navigation'
import type { AssistantView } from '@/lib/assistant/access'
import { pickSuggestions } from '@/lib/assistant/suggestions'
import { WorkspaceAssistant } from './WorkspaceAssistant'

// The chat, or a plain explanation of why it isn't available. Used by the home page and the panel.
export function AssistantSurface({ view, compact, newBakery }: { view: AssistantView; compact?: boolean; newBakery?: boolean }) {
  const pathname = usePathname()
  switch (view.state) {
    case 'ready': return (
      <WorkspaceAssistant
        key={view.scope} scope={view.scope} domainKey={view.domainKey} compact={compact} page={pathname}
        suggestions={pickSuggestions(view.suggestions, pathname, { newBakery, most: compact ? 3 : 4 })}
      />
    )
    case 'not-set-up': return (
      <div className="card" role="status">
        <p><strong>The assistant isn’t set up yet.</strong></p>
        <p>{view.owner ? 'Its AI connection needs attention before it can answer questions.' : 'You’ll be able to ask questions here once it’s ready.'} Everything else in your workspace works as usual.</p>
      </div>
    )
    case 'paused': return (
      <div className="card" role="status">
        <p><strong>The assistant is turned off for now.</strong></p>
        <p>This is temporary. Your saved chats are kept, and everything else in your workspace works as usual.</p>
      </div>
    )
    default: {
      const exhaustive: never = view
      return exhaustive
    }
  }
}
