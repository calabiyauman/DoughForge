import { headers } from 'next/headers'
import { allowedSession } from '@/lib/admin/suspension'
import { getAuth } from '@/lib/auth'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { WorkspaceAuthError, WorkspaceConfigError } from '@/lib/workspace/errors'
import { getMongoDb } from '@/lib/workspace/mongo'
import type { WorkspaceActor } from '@/lib/workspace/types'

async function getWorkspaceSession(): Promise<{ actor: WorkspaceActor; sessionId: string } | null> {
  if (!isWorkspaceConfigured()) {
    throw new WorkspaceConfigError()
  }
  const auth = await getAuth()
  const session = await allowedSession(await getMongoDb(), await auth.api.getSession({ headers: await headers() }))
  if (!session) {
    return null
  }
  return {
    actor: {
      userId: session.user.id,
      email: session.user.email,
      name: session.user.name,
    },
    sessionId: session.session.id,
  }
}

export async function getWorkspaceActor(): Promise<WorkspaceActor | null> {
  return (await getWorkspaceSession())?.actor ?? null
}

// For flows that leave the site and must come back to the same signed-in session.
export async function requireWorkspaceSession(): Promise<{ actor: WorkspaceActor; sessionId: string }> {
  const session = await getWorkspaceSession()
  if (!session) {
    throw new WorkspaceAuthError()
  }
  return session
}

export async function requireWorkspaceActor(): Promise<WorkspaceActor> {
  const actor = await getWorkspaceActor()
  if (!actor) {
    throw new WorkspaceAuthError()
  }
  return actor
}
