import { ANALYTICS_RETENTION_DAYS } from '@/lib/workspace/analytics'
import { isWorkspaceConfigured, missingWorkspaceConfig } from '@/lib/workspace/config'
import { getKillSwitchState, isKillSwitchSurfaceDisabled, type KillSwitchState } from '@/lib/workspace/killSwitch'

export const ANALYTICS_INTAKE_STATUSES = ['open', 'disabled', 'unavailable'] as const
export type AnalyticsIntakeStatus = (typeof ANALYTICS_INTAKE_STATUSES)[number]

export interface WorkspaceHealth {
  ok: boolean
  configured: boolean
  mongo: 'ok' | 'unavailable' | 'error'
  missing: string[]
  killSwitch: KillSwitchState
  analyticsIntake: AnalyticsIntakeStatus
  analyticsRetentionDays: number
  publicDemoShop: 'available'
  exportMode: 'on-demand'
  restoreMode: 'local'
}

type EnvMap = Record<string, string | undefined>

export function analyticsIntakeStatus(
  configured: boolean,
  mongo: WorkspaceHealth['mongo'],
  env?: EnvMap
): AnalyticsIntakeStatus {
  if (!configured) return 'unavailable'
  if (isKillSwitchSurfaceDisabled('analytics-intake', env ?? process.env)) return 'disabled'
  switch (mongo) {
    case 'ok':
      return 'open'
    case 'unavailable':
    case 'error':
      return 'unavailable'
    default: {
      const exhaustive: never = mongo
      return exhaustive
    }
  }
}

function operationalFields(
  configured: boolean,
  mongo: WorkspaceHealth['mongo'],
  env?: EnvMap
): Pick<WorkspaceHealth, 'analyticsIntake' | 'analyticsRetentionDays' | 'publicDemoShop' | 'exportMode' | 'restoreMode'> {
  return {
    analyticsIntake: analyticsIntakeStatus(configured, mongo, env),
    analyticsRetentionDays: ANALYTICS_RETENTION_DAYS,
    publicDemoShop: 'available',
    exportMode: 'on-demand',
    restoreMode: 'local',
  }
}

export function unconfiguredWorkspaceHealth(env?: EnvMap): WorkspaceHealth {
  const killSwitch = getKillSwitchState(env)
  return {
    ok: false,
    configured: false,
    mongo: 'unavailable',
    missing: missingWorkspaceConfig(env),
    killSwitch,
    ...operationalFields(false, 'unavailable', env),
  }
}

export async function getWorkspaceHealth(
  pingMongo: () => Promise<void>,
  env?: EnvMap
): Promise<WorkspaceHealth> {
  const killSwitch = getKillSwitchState(env)
  if (!isWorkspaceConfigured(env)) {
    return { ...unconfiguredWorkspaceHealth(env), killSwitch }
  }
  try {
    await pingMongo()
    return {
      ok: true,
      configured: true,
      mongo: 'ok',
      missing: [],
      killSwitch,
      ...operationalFields(true, 'ok', env),
    }
  } catch {
    return {
      ok: false,
      configured: true,
      mongo: 'error',
      missing: [],
      killSwitch,
      ...operationalFields(true, 'error', env),
    }
  }
}

export function workspaceHealthOmitsSecrets(health: WorkspaceHealth): boolean {
  const serialized = JSON.stringify(health)
  return !/(mongodb(\+srv)?:\/\/|better_auth_secret\s*=|password=|authorization:)/i.test(serialized)
}
