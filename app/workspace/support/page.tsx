import { redirect } from 'next/navigation'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getWorkspaceActor } from '@/lib/workspace/session'
import { getMongoDb } from '@/lib/workspace/mongo'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { getWorkspaceHealth } from '@/lib/workspace/health'
import { getBakerySupportView, getWorkspaceSnapshot } from '@/lib/workspace/service'
import type { MonitoringCheckStatus } from '@/lib/workspace/types'

export const dynamic = 'force-dynamic'

function checkStatusLabel(status: MonitoringCheckStatus): string {
  switch (status) {
    case 'ok':
      return 'ok'
    case 'attention':
      return 'attention'
    case 'unavailable':
      return 'unavailable'
    case 'disabled':
      return 'disabled'
    default: {
      const exhaustive: never = status
      return exhaustive
    }
  }
}

export default async function WorkspaceSupportPage() {
  if (!isWorkspaceConfigured()) return null

  const actor = await getWorkspaceActor()
  if (!actor) redirect('/sign-in?next=/workspace/support')

  const store = await getMongoWorkspaceStore()
  const snapshot = await getWorkspaceSnapshot(store, actor)
  if (!snapshot || !snapshot.bakery.onboardingComplete) {
    redirect('/workspace/onboarding')
  }

  const health = await getWorkspaceHealth(async () => {
    const db = await getMongoDb()
    await db.command({ ping: 1 })
  })
  const support = await getBakerySupportView(store, actor, health)

  return (
    <main id="main-content">
      <h1>Bakery support</h1>
      <p className="muted">
        Local operational checks for {support.bakeryName}. No paid monitoring vendor, Stripe allowance, or admin billing is used.
      </p>
      <div className="card">
        <h2>Usage counts</h2>
        <p>
          {support.counts.catalogItems} catalog items
          {' · '}
          {support.counts.requests} requests
          {' · '}
          {support.counts.waitlists} waitlists
        </p>
        <p className="muted">
          {support.counts.campaignDrafts} drafts · {support.counts.salesRows} sales rows · {support.counts.photoCount} photos
        </p>
      </div>
      <div className="card">
        <h2>Operational checks</h2>
        <ul className="checklist">
          {support.checks.map((item) => (
            <li key={item.id}>
              <strong>{item.label}</strong> · {checkStatusLabel(item.status)}
              <br />
              <span className="muted">{item.detail}</span>
            </li>
          ))}
        </ul>
        <p className="muted">{support.note}</p>
      </div>
      <p><a href="/workspace">Back to workspace</a></p>
    </main>
  )
}
