import { orderEmails } from '@/lib/orderEmail/server'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { requireWorkspaceActor } from '@/lib/workspace/session'
import { assistantConfig } from './config'
import { creativeServices } from './creativeServer'
import { handleAssistant } from './handler'
import { assistantState } from './mongo'
import { responsesModel } from './responses'

export function assistantRequest(request: Request, endpoint: 'chat' | 'actions') {
  return handleAssistant(request, endpoint, {
    actor: requireWorkspaceActor,
    workspace: getMongoWorkspaceStore,
    state: assistantState,
    orderEmails,
    enabled: () => !!assistantConfig(),
    model: responsesModel,
    creative: creativeServices,
  })
}
