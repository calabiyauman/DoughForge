import { assistantState } from '@/lib/assistant/mongo'
import { responsesModel } from '@/lib/assistant/responses'
import { draftReply } from '@/lib/social/draft'
import { socialAction } from '@/lib/social/http'
import { createOrder, deleteConversation, listConversations, openConversation, sendReply, setManual } from '@/lib/social/inbox'
import { WorkspaceError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { isKillSwitchSurfaceDisabled } from '@/lib/workspace/killSwitch'
import { requireWorkspaceActor } from '@/lib/workspace/session'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 45

export async function POST(request: Request) {
  return socialAction(request, () => requireWorkspaceActor(), async (social, input) => {
    const refresh = async () => ({ ...await openConversation(social, input.id), conversations: await listConversations(social) })
    switch (input.action) {
      case 'list': return { conversations: await listConversations(social) }
      case 'open': return openConversation(social, input.id)
      case 'draft':
        if (!process.env.OPENAI_API_KEY?.trim() || isKillSwitchSurfaceDisabled('assistant')) {
          throw new WorkspaceError(503, 'assistant_unavailable', 'Suggested replies aren’t available right now. Write your own reply.')
        }
        return { draft: await draftReply(social, input.id, await assistantState(), responsesModel) }
      case 'send': await sendReply(social, input); return refresh()
      case 'manual': await setManual(social, input); return refresh()
      case 'order': await createOrder(social, input); return refresh()
      case 'delete': await deleteConversation(social, input); return { conversations: await listConversations(social) }
      default: throw new WorkspaceValidationError(['Choose what to do with this conversation.'])
    }
  })
}
