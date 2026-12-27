import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getMongoDb } from '@/lib/workspace/mongo'
import { openWorkspacePage } from '@/lib/workspace/page'
import { getWorkspaceHealth } from '@/lib/workspace/health'
import { ANALYTICS_RETENTION_DAYS } from '@/lib/workspace/analytics'
import { roleAllows } from '@/lib/workspace/authorization'
import { getBakerySupportView, listBakeryAnalytics } from '@/lib/workspace/service'
import type { BakerySupportCheck, MonitoringCheckStatus } from '@/lib/workspace/types'

export const dynamic = 'force-dynamic'

function checkStatusLabel(status: MonitoringCheckStatus): string {
  switch (status) {
    case 'ok':
      return 'Working'
    case 'attention':
      return 'Limited'
    case 'unavailable':
      return 'Not available'
    case 'disabled':
      return 'Turned off by DoughForge'
    default: {
      const exhaustive: never = status
      return exhaustive
    }
  }
}

const CHECKS: Record<BakerySupportCheck['id'], string> = {
  'workspace-configured': 'Workspace',
  'mongo-reachable': 'Saving your work',
  'kill-switch': 'All DoughForge features',
  'public-shop': 'Your public shop',
  'public-site': 'Your bakery site',
  'analytics-intake': 'Counting shop visits',
  'backup-export': 'Backups',
  restore: 'Restoring a backup',
  retention: 'Clearing old visit records',
}

function size(bytes: number): string {
  return bytes < 1_000_000 ? `${Math.ceil(bytes / 1000)} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`
}

export default async function WorkspaceSupportPage() {
  if (!isWorkspaceConfigured()) return null
  const { actor, store, snapshot, role } = await openWorkspacePage('/workspace/support')
  const analytics = roleAllows(role, 'read-analytics') ? await listBakeryAnalytics(store, actor) : null

  const health = await getWorkspaceHealth(async () => {
    const db = await getMongoDb()
    await db.command({ ping: 1 })
  })
  const support = await getBakerySupportView(store, actor, health)

  return (
    <main id="main-content">
      <h1>Bakery support</h1>
      <p>If something isn’t working, check here first. When you ask DoughForge for help, include your account ID from <a href="/account">your account page</a>.</p>
      <div className="card">
        <h2>Is everything working?</h2>
        <ul className="rows">
          {support.checks.map((item) => <li key={item.id}><strong>{CHECKS[item.id]}</strong> · {checkStatusLabel(item.status)}</li>)}
        </ul>
        <details className="quiet">
          <summary>Details to share with DoughForge</summary>
          <ul>{support.checks.map((item) => <li key={item.id}>{item.label}: {item.detail}</li>)}</ul>
        </details>
      </div>
      <div className="card">
        <h2>What’s saved here</h2>
        <p>
          Products: {support.counts.catalogItems} · orders: {support.counts.requests}, {support.counts.waitlists} on the waitlist · {support.counts.campaignDrafts} campaign drafts
          {' · '}{support.counts.salesRows} sales rows · {support.counts.photoCount} photos. About {size(snapshot.usage.estimatedStoredBytes)} in all.
        </p>
      </div>
      {analytics ? (
        <details>
          <summary>Recent activity</summary>
          <p className="muted">The latest visits and actions on your shop, site and workspace. Kept for {ANALYTICS_RETENTION_DAYS} days.</p>
          {analytics.recent.length === 0 ? <p>Nothing recorded yet.</p> : (
            <ul>{analytics.recent.map((event, index) => <li key={index}>{event.name.replace(/_/g, ' ')} · {event.path}</li>)}</ul>
          )}
        </details>
      ) : null}
    </main>
  )
}
