import type { Db } from 'mongodb'
import { monthlyBudgetUsd } from '@/lib/assistant/config'
import { demoStore } from '@/lib/demoBooking/store'
import type { EarlyAccessStore } from '@/lib/earlyAccess/types'
import { getKillSwitchState } from '@/lib/workspace/killSwitch'
import { accountCounts, bakeryNames } from './accounts'
import { aiSpending } from './bakeries'
import { QUERY_MS } from './database'
import { inviteStore } from './invites'
import { viewsThisWeek } from './pageViews'
import type { Auth } from './password'
import { countByStatus, rolloutRequests } from './rollout'
import { ACCOUNT_ACCESS, BAKERY_CONTROLS, type AccountAccess, type BakeryControls } from './suspension'

export interface AttentionItem { text: string; href?: string }

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

export async function adminOverview(auth: Auth, db: Db, earlyAccess: EarlyAccessStore, now = Date.now()) {
  const limit = { maxTimeMS: QUERY_MS }
  const weekAgo = new Date(now - 7 * 86_400_000).toISOString()
  const bakeries = db.collection('bakeries')
  const [accounts, bakeryTotal, newBakeries, unfinished, rollout, pageViews, spending, broken, suspendedAccounts, controls, demos] = await Promise.all([
    accountCounts(auth, now),
    bakeries.countDocuments({}, limit),
    bakeries.countDocuments({ createdAt: { $gte: weekAgo } }, limit),
    bakeries.countDocuments({ onboardingComplete: { $ne: true } }, limit),
    rolloutRequests(earlyAccess, inviteStore(db)),
    viewsThisWeek(db, now),
    aiSpending(db),
    db.collection<{ bakeryId: string }>('bakeryConnections')
      .find({ status: 'needs-reconnecting' }, { projection: { _id: 0, bakeryId: 1 } }).toArray(),
    db.collection<AccountAccess>(ACCOUNT_ACCESS).countDocuments({ suspended: { $ne: false } }, limit),
    db.collection<BakeryControls>(BAKERY_CONTROLS).find({}).toArray(),
    demoStore(db, () => new Date(now)).list(),
  ])

  const budgets = new Map(controls.map(({ _id, monthlyBudgetUsd: budget }) => [_id, budget]))
  const nearBudget = spending.filter(({ bakeryId, spentUsd }) => spentUsd > 0 && spentUsd >= 0.8 * (budgets.get(bakeryId) ?? monthlyBudgetUsd()))
  const names = await bakeryNames(db, [...broken, ...nearBudget].map(({ bakeryId }) => bakeryId))
  const suspendedBakeries = controls.filter(({ suspended }) => suspended !== false).length
  // The tile counts people who asked, not everyone who was invited.
  const requests = rollout.filter(({ direct }) => !direct)
  const statuses = countByStatus(requests)
  const demosWaiting = demos.filter(({ status }) => status === 'requested').length
  const demosToday = demos.filter(({ status, start }) => status === 'booked' && start && start.getTime() > now && start.getTime() < now + 86_400_000).length
  const link = (bakeryId: string) => `/admin/bakeries/${encodeURIComponent(bakeryId)}`

  const attention: AttentionItem[] = [
    ...getKillSwitchState().disabled.map(surface => ({ text: `The “${surface}” feature is switched off for everyone by DOUGHFORGE_KILL_SWITCH.` })),
    ...[...new Set(broken.map(({ bakeryId }) => bakeryId))].map(id => ({ text: `${names.get(id) ?? 'A bakery'} needs to reconnect a service.`, href: link(id) })),
    ...nearBudget.map(({ bakeryId }) => ({ text: `${names.get(bakeryId) ?? 'A bakery'} has used 80% or more of this month’s AI budget.`, href: link(bakeryId) })),
    ...(statuses.new ? [{ text: `${plural(statuses.new, 'early-access request is', 'early-access requests are')} waiting for a decision.`, href: '/admin/rollout' }] : []),
    ...(demosToday ? [{ text: `${plural(demosToday, 'demo is', 'demos are')} booked in the next 24 hours.`, href: '/admin/demos' }] : []),
    ...(demosWaiting ? [{ text: `${plural(demosWaiting, 'person is', 'people are')} waiting for a demo time.`, href: '/admin/demos' }] : []),
    ...(suspendedAccounts ? [{ text: `${plural(suspendedAccounts, 'account is', 'accounts are')} suspended.`, href: '/admin/accounts' }] : []),
    ...(suspendedBakeries ? [{ text: `${plural(suspendedBakeries, 'bakery is', 'bakeries are')} suspended.`, href: '/admin/bakeries' }] : []),
  ]
  return {
    accounts, requests: { total: requests.length, ...statuses }, pageViews, attention,
    bakeries: { total: bakeryTotal, newThisWeek: newBakeries, unfinished },
    aiSpentUsd: spending.reduce((total, { spentUsd }) => total + spentUsd, 0),
  }
}
