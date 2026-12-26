import { isWorkspaceConfigured, missingWorkspaceConfig } from '@/lib/workspace/config'

export interface WorkspaceHealth {
  ok: boolean
  configured: boolean
  mongo: 'ok' | 'unavailable' | 'error'
  missing: string[]
}

export function unconfiguredWorkspaceHealth(env?: Record<string, string | undefined>): WorkspaceHealth {
  return {
    ok: false,
    configured: false,
    mongo: 'unavailable',
    missing: missingWorkspaceConfig(env),
  }
}

export async function getWorkspaceHealth(
  pingMongo: () => Promise<void>,
  env?: Record<string, string | undefined>
): Promise<WorkspaceHealth> {
  if (!isWorkspaceConfigured(env)) {
    return unconfiguredWorkspaceHealth(env)
  }
  try {
    await pingMongo()
    return { ok: true, configured: true, mongo: 'ok', missing: [] }
  } catch {
    return { ok: false, configured: true, mongo: 'error', missing: [] }
  }
}
