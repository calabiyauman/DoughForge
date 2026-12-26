import { ANALYTICS_RETENTION_DAYS } from '@/lib/workspace/analytics'
import { roleAllows } from '@/lib/workspace/authorization'
import type { WorkspaceHealth } from '@/lib/workspace/health'
import { getKillSwitchState, isKillSwitchSurfaceDisabled, KILL_SWITCH_SURFACES } from '@/lib/workspace/killSwitch'
import { shopLinkState, siteLinkState, type PublicLinkState } from '@/lib/workspace/publicAvailability'
import type {
  Bakery,
  BakerySupportCheck,
  BakerySupportCounts,
  BakerySupportView,
  Membership,
  MonitoringCheckStatus,
  ShopRequest,
  WorkspaceUsage,
} from '@/lib/workspace/types'

type EnvMap = Record<string, string | undefined>

function check(
  id: BakerySupportCheck['id'],
  label: string,
  status: MonitoringCheckStatus,
  detail: string
): BakerySupportCheck {
  return { id, label, status, detail }
}

function linkStateDetail(kind: 'shop' | 'site', state: Exclude<PublicLinkState, 'open'>): string {
  switch (state) {
    case 'not_yet_open':
      return `This bakery ${kind} is not open yet.`
    case 'expired':
      return `This bakery ${kind} link has expired.`
    default: {
      const exhaustive: never = state
      return exhaustive
    }
  }
}

export function supportCounts(usage: WorkspaceUsage, requests: ShopRequest[]): BakerySupportCounts {
  return {
    catalogItems: usage.catalogItems,
    campaignDrafts: usage.campaignDrafts,
    salesRows: usage.salesRows,
    photoCount: usage.photoCount,
    requests: requests.length,
    waitlists: requests.filter((request) => request.status === 'waitlisted').length,
  }
}

function configuredCheck(health: WorkspaceHealth): BakerySupportCheck {
  if (health.configured) {
    return check('workspace-configured', 'Workspace configured', 'ok', 'Required workspace environment names are set.')
  }
  return check(
    'workspace-configured',
    'Workspace configured',
    'unavailable',
    `Workspace stays closed until these names are set: ${health.missing.join(', ') || 'required workspace names'}.`
  )
}

function mongoCheck(health: WorkspaceHealth): BakerySupportCheck {
  switch (health.mongo) {
    case 'ok':
      return check('mongo-reachable', 'Mongo reachable', 'ok', 'The local workspace store responded.')
    case 'unavailable':
      return check('mongo-reachable', 'Mongo reachable', 'unavailable', 'Mongo is unavailable while workspace config is missing.')
    case 'error':
      return check('mongo-reachable', 'Mongo reachable', 'unavailable', 'The local workspace store did not respond.')
    default: {
      const exhaustive: never = health.mongo
      return exhaustive
    }
  }
}

function killSwitchCheck(env: EnvMap): BakerySupportCheck {
  const killSwitch = getKillSwitchState(env)
  if (killSwitch.defaultSafe) {
    return check(
      'kill-switch',
      'Launch kill switch',
      'ok',
      `Default safe. Listed surfaces stay available: ${KILL_SWITCH_SURFACES.join(', ')}.`
    )
  }
  return check(
    'kill-switch',
    'Launch kill switch',
    'disabled',
    `Disabled surfaces: ${killSwitch.disabled.join(', ')}.`
  )
}

function publicShopCheck(bakery: Bakery, today: string, env: EnvMap): BakerySupportCheck {
  if (isKillSwitchSurfaceDisabled('public-shop', env)) {
    return check('public-shop', 'Public shop', 'disabled', 'Public shop ordering is closed by the local launch kill switch.')
  }
  if (!bakery.onboardingComplete || !bakery.storefront.enabled) {
    return check('public-shop', 'Public shop', 'unavailable', 'This bakery shop is turned off.')
  }
  const state = shopLinkState(bakery.storefront, today)
  switch (state) {
    case 'open':
      return check('public-shop', 'Public shop', 'ok', `Public shop /shop/${bakery.storefront.slug} is available.`)
    case 'not_yet_open':
    case 'expired':
      return check('public-shop', 'Public shop', 'attention', linkStateDetail('shop', state))
    default: {
      const exhaustive: never = state
      return exhaustive
    }
  }
}

function publicSiteCheck(bakery: Bakery, today: string, env: EnvMap): BakerySupportCheck {
  if (isKillSwitchSurfaceDisabled('public-sites', env)) {
    return check('public-site', 'Public site', 'disabled', 'Public branded sites are closed by the local launch kill switch.')
  }
  if (!bakery.onboardingComplete || !bakery.storefront.siteEnabled) {
    return check('public-site', 'Public site', 'unavailable', 'This bakery site is turned off.')
  }
  const state = siteLinkState(bakery.storefront, today)
  switch (state) {
    case 'open':
      return check('public-site', 'Public site', 'ok', `Public site /site/${bakery.storefront.slug} is available.`)
    case 'not_yet_open':
    case 'expired':
      return check('public-site', 'Public site', 'attention', linkStateDetail('site', state))
    default: {
      const exhaustive: never = state
      return exhaustive
    }
  }
}

function analyticsIntakeCheck(health: WorkspaceHealth): BakerySupportCheck {
  switch (health.analyticsIntake) {
    case 'open':
      return check('analytics-intake', 'Analytics intake', 'ok', 'First-party page-view intake is open. Meta and Google tags stay off.')
    case 'disabled':
      return check('analytics-intake', 'Analytics intake', 'disabled', 'Analytics intake is closed by the local launch kill switch.')
    case 'unavailable':
      return check('analytics-intake', 'Analytics intake', 'unavailable', 'Analytics intake stays closed while workspace storage is unavailable.')
    default: {
      const exhaustive: never = health.analyticsIntake
      return exhaustive
    }
  }
}

function backupExportCheck(health: WorkspaceHealth, role: Membership['role']): BakerySupportCheck {
  if (!health.ok) {
    return check(
      'backup-export',
      'Backup and privacy export',
      'unavailable',
      'On-demand privacy export stays closed while workspace storage is unavailable.'
    )
  }
  if (roleAllows(role, 'export-bakery')) {
    return check(
      'backup-export',
      'Backup and privacy export',
      'ok',
      'A tenant-scoped privacy export can be downloaded on demand. DoughForge does not store a paid backup copy.'
    )
  }
  return check(
    'backup-export',
    'Backup and privacy export',
    'attention',
    'On-demand privacy export is available to owners and managers. Employees can see that the feature exists.'
  )
}

function restoreCheck(health: WorkspaceHealth, role: Membership['role']): BakerySupportCheck {
  if (!health.ok) {
    return check('restore', 'Local restore', 'unavailable', 'Local restore stays closed while workspace storage is unavailable.')
  }
  if (roleAllows(role, 'restore-bakery')) {
    return check('restore', 'Local restore', 'ok', 'Owners can preview and restore a same-bakery privacy export locally.')
  }
  if (roleAllows(role, 'preview-restore-bakery')) {
    return check('restore', 'Local restore', 'attention', 'Managers can preview a same-bakery restore. Applying a restore stays owner-only.')
  }
  return check('restore', 'Local restore', 'attention', 'Restore is available locally for owners. Employees can see that the feature exists.')
}

function retentionCheck(): BakerySupportCheck {
  return check(
    'retention',
    'Retention window',
    'ok',
    `First-party analytics events older than ${ANALYTICS_RETENTION_DAYS} days are dropped locally.`
  )
}

export function buildBakerySupportView(input: {
  bakery: Bakery
  membership: Membership
  usage: WorkspaceUsage
  requests: ShopRequest[]
  health: WorkspaceHealth
  today: string
  env?: EnvMap
}): BakerySupportView {
  const env = input.env ?? process.env
  return {
    bakeryName: input.bakery.name,
    slug: input.bakery.storefront.slug,
    role: input.membership.role,
    counts: supportCounts(input.usage, input.requests),
    checks: [
      configuredCheck(input.health),
      mongoCheck(input.health),
      killSwitchCheck(env),
      publicShopCheck(input.bakery, input.today, env),
      publicSiteCheck(input.bakery, input.today, env),
      analyticsIntakeCheck(input.health),
      backupExportCheck(input.health, input.membership.role),
      restoreCheck(input.health, input.membership.role),
      retentionCheck(),
    ],
    note: 'Local launch monitoring only. No paid vendor, Stripe allowance, or admin billing is used. Secrets and environment values are omitted.',
  }
}
