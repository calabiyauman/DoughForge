import { WorkspaceConfigError } from '@/lib/workspace/errors'

export interface WorkspaceConfig {
  mongodbUri: string
  mongodbDb: string
  authSecret: string
  authUrl: string | undefined
}

const REQUIRED_ENV = ['MONGODB_URI', 'MONGODB_DB', 'BETTER_AUTH_SECRET'] as const

type EnvMap = Record<string, string | undefined>

export function missingWorkspaceConfig(env: EnvMap = process.env): string[] {
  return REQUIRED_ENV.filter((name) => {
    const value = env[name]
    return typeof value !== 'string' || value.trim() === ''
  })
}

export function isWorkspaceConfigured(env: EnvMap = process.env): boolean {
  try {
    getWorkspaceConfig(env)
    return true
  } catch (error) {
    if (error instanceof WorkspaceConfigError) return false
    throw error
  }
}

export function getWorkspaceConfig(env: EnvMap = process.env): WorkspaceConfig {
  const missing = missingWorkspaceConfig(env)
  if (missing.length > 0) {
    throw new WorkspaceConfigError(
      `Bakery workspace is unavailable because ${missing.join(', ')} ${missing.length === 1 ? 'is' : 'are'} not set.`
    )
  }

  const authSecret = env.BETTER_AUTH_SECRET!.trim()
  if (authSecret.length < 32) {
    throw new WorkspaceConfigError('BETTER_AUTH_SECRET must be at least 32 characters.')
  }

  return {
    mongodbUri: env.MONGODB_URI!.trim(),
    mongodbDb: env.MONGODB_DB!.trim(),
    authSecret,
    authUrl: env.BETTER_AUTH_URL?.trim() || undefined,
  }
}
