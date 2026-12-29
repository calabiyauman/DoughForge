import { WorkspaceKillSwitchError } from '@/lib/workspace/errors'

export const LAUNCH_KILL_SWITCH_ENV = 'DOUGHFORGE_KILL_SWITCH'

export const KILL_SWITCH_SURFACES = [
  'public-shop',
  'public-sites',
  'website-import',
  'ai-context-import',
  'analytics-intake',
  'new-onboarding',
  'assistant',
  'email',
  'connections',
  'early-access',
  'admin-inbox',
  'password-reset',
  'demo-booking',
  'google-places',
] as const

export type KillSwitchSurface = (typeof KILL_SWITCH_SURFACES)[number]

export interface KillSwitchState {
  defaultSafe: boolean
  disabled: KillSwitchSurface[]
}

type EnvMap = Record<string, string | undefined>

export function isKillSwitchSurface(value: string): value is KillSwitchSurface {
  return (KILL_SWITCH_SURFACES as readonly string[]).includes(value)
}

function isSafeOffValue(value: string): boolean {
  switch (value) {
    case '':
    case '0':
    case 'false':
    case 'off':
    case 'none':
      return true
    default:
      return false
  }
}

function isAllSurfacesValue(value: string): boolean {
  switch (value) {
    case '1':
    case 'true':
    case 'yes':
    case 'on':
    case 'all':
      return true
    default:
      return false
  }
}

export function parseKillSwitchSurfaces(raw: string | undefined): KillSwitchSurface[] {
  const value = (raw ?? '').trim().toLowerCase()
  if (isSafeOffValue(value)) return []
  if (isAllSurfacesValue(value)) return [...KILL_SWITCH_SURFACES]

  const disabled: KillSwitchSurface[] = []
  for (const token of value.split(/[,\s]+/).filter(Boolean)) {
    if (isKillSwitchSurface(token) && !disabled.includes(token)) {
      disabled.push(token)
    }
  }
  return disabled
}

export function getKillSwitchState(env: EnvMap = process.env): KillSwitchState {
  const disabled = parseKillSwitchSurfaces(env[LAUNCH_KILL_SWITCH_ENV])
  return {
    defaultSafe: disabled.length === 0,
    disabled,
  }
}

export function isKillSwitchSurfaceDisabled(surface: KillSwitchSurface, env: EnvMap = process.env): boolean {
  return parseKillSwitchSurfaces(env[LAUNCH_KILL_SWITCH_ENV]).includes(surface)
}

export function killSwitchMessage(surface: KillSwitchSurface): string {
  switch (surface) {
    case 'public-shop':
      return 'This shop isn’t taking orders right now. Please check back later.'
    case 'public-sites':
      return 'This bakery site isn’t available right now. Please check back later.'
    case 'website-import':
      return 'Importing from a website is paused for now. Please try again later.'
    case 'ai-context-import':
      return 'Importing notes is paused for now. Please try again later.'
    case 'analytics-intake':
      return 'Counting page views is paused for now.'
    case 'new-onboarding':
      return 'Setting up a new bakery is paused for now. Please try again later.'
    case 'assistant':
      return 'The assistant is paused for now. Please try again later.'
    case 'email':
      return 'Customer order emails are paused for now.'
    case 'connections':
      return 'Connections to other accounts are paused for now. Please try again later.'
    case 'early-access':
      return 'Early access requests are paused for now. Please try again later.'
    case 'admin-inbox':
      return 'The site owner’s email inbox is temporarily disabled by the local launch kill switch.'
    case 'password-reset':
      return 'Password reset is paused for now. Please try again later.'
    case 'demo-booking':
      return 'Demo booking is paused for now. Please try again later.'
    case 'google-places':
      return 'Google Maps is paused for now. Please try again later.'
    default: {
      const exhaustive: never = surface
      return exhaustive
    }
  }
}

export function assertKillSwitchOpen(surface: KillSwitchSurface, env: EnvMap = process.env): void {
  if (isKillSwitchSurfaceDisabled(surface, env)) {
    throw new WorkspaceKillSwitchError(killSwitchMessage(surface), surface)
  }
}
