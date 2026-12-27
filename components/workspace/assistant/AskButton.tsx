import { assistantAccess } from '@/lib/assistant/access'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import type { WorkspaceActor } from '@/lib/workspace/types'
import { AskPanel } from './AskPanel'

// Rendered by the workspace layout. If access can't be checked, the page simply has no button.
export async function AskButton({ actor }: { actor: WorkspaceActor }) {
  const access = await getMongoWorkspaceStore().then(store => assistantAccess(store, actor)).catch(() => {
    console.error('The Ask DoughForge button is hidden: assistant access could not be checked.')
    return null
  })
  return access?.allowed ? <AskPanel view={access.view} /> : null
}
