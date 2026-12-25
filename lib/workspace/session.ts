import { headers } from 'next/headers'
import { getAuth } from '@/lib/auth'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { WorkspaceAuthError, WorkspaceConfigError } from '@/lib/workspace/errors'
import type { WorkspaceActor } from '@/lib/workspace/types'

export async function getWorkspaceActor(): Promise<WorkspaceActor | null> {
  if (!isWorkspaceConfigured()) {
    throw new WorkspaceConfigError()
  }
  const auth = await getAuth()
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user?.id) {
    return null
  }
  return {
    userId: session.user.id,
    email: session.user.email,
    name: session.user.name,
  }
}

export async function requireWorkspaceActor(): Promise<WorkspaceActor> {
  const actor = await getWorkspaceActor()
  if (!actor) {
    throw new WorkspaceAuthError()
  }
  return actor
}
