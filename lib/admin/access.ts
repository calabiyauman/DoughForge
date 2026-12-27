import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { isSiteOwner } from '@/lib/earlyAccess/gate'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getWorkspaceActor } from '@/lib/workspace/session'
import type { WorkspaceActor } from '@/lib/workspace/types'

type Env = Record<string, string | undefined>

// The only way in. A bakery role never counts, and an empty owner setting lets nobody in.
export async function siteOwner(actor: () => Promise<WorkspaceActor | null>, env: Env = process.env): Promise<WorkspaceActor | null> {
  if (!isWorkspaceConfigured(env) || !env.DOUGHFORGE_OWNER_USER_IDS?.trim()) return null
  const person = await actor()
  return person && isSiteOwner(person.userId, env) ? person : null
}

// A "not found" page still shows its title, so only the owner gets one that names the page.
export async function adminTitle(title: string): Promise<Metadata> {
  const owner = await siteOwner(getWorkspaceActor)
  return { title: owner ? `${title} | DoughForge admin` : 'DoughForge', robots: { index: false, follow: false } }
}

// Every admin page calls this itself. A layout isn't enough: Next.js can render a page
// without rendering its layout again.
export async function requireSiteOwner(): Promise<WorkspaceActor> {
  return await siteOwner(getWorkspaceActor) ?? notFound()
}
