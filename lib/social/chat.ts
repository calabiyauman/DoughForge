import type { Connections, PageView } from '@/lib/connections/service'
import { assertMembershipAction } from '@/lib/workspace/authorization'
import { WorkspaceAuthError, WorkspaceError, WorkspaceForbiddenError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { getPublicBakerySite, getPublicStorefront, resolveMembership } from '@/lib/workspace/service'
import type { WorkspaceStore } from '@/lib/workspace/store'
import type { Bakery, WorkspaceActor } from '@/lib/workspace/types'
import type { ChatLink } from './chatLinks'
import { connectedPage } from './page'

export const chatButtonOn = (bakery: Pick<Bakery, 'chatButton'>) => bakery.chatButton !== false

// Only for a Page whose messages reach the inbox. The Instagram account is saved only
// when its messages were allowed too.
export function chatLinksFor(page: PageView | null): ChatLink[] {
  if (!page?.messaging || !/^\d{1,30}$/.test(page.id)) return []
  const links: ChatLink[] = [{ channel: 'messenger', url: `https://m.me/${page.id}` }]
  if (page.instagramId && /^[A-Za-z0-9._]{1,30}$/.test(page.instagramName)) {
    links.push({ channel: 'instagram', url: `https://ig.me/m/${page.instagramName}` })
  }
  return links
}

// Never stops a public page from loading.
export async function publicChatLinks(
  store: WorkspaceStore, connections: () => Promise<Connections>, slug: string, surface: 'shop' | 'site',
  env: Record<string, string | undefined> = process.env
): Promise<ChatLink[]> {
  try {
    const bakery = await store.findBakeryBySlug(slug)
    if (!bakery || !chatButtonOn(bakery)) return []
    const links = chatLinksFor(await connectedPage(await connections(), bakery.id))
    if (!links.length) return []
    switch (surface) {
      case 'shop': await getPublicStorefront(store, slug, env); break
      case 'site': await getPublicBakerySite(store, slug, env); break
      default: {
        const exhaustive: never = surface
        return exhaustive
      }
    }
    return links
  } catch (error) {
    if (!(error instanceof WorkspaceError)) console.error('The chat button could not be loaded.')
    return []
  }
}

// The owner alone connects the Page and answers its messages, so the owner decides.
export async function saveChatButton(store: WorkspaceStore, actor: WorkspaceActor | null, on: unknown, bakeryId?: string): Promise<boolean> {
  if (!actor?.userId) throw new WorkspaceAuthError()
  const membership = await resolveMembership(store, actor.userId, bakeryId)
  if (!membership || membership.userId !== actor.userId) throw new WorkspaceForbiddenError()
  assertMembershipAction(membership, membership.bakeryId, 'manage-connections')
  if (typeof on !== 'boolean') throw new WorkspaceValidationError(['Choose whether to show the chat button.'])
  await store.setBakeryChatButton(membership.bakeryId, on, new Date().toISOString())
  return on
}
