import { WorkspaceBillingForm } from '@/components/workspace/WorkspaceBillingForm'
import { getBakeryBilling } from '@/lib/billing/service'
import { getMongoBillingStore } from '@/lib/billing/mongoStore'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { openWorkspacePage } from '@/lib/workspace/page'

export const dynamic = 'force-dynamic'

export default async function BillingSettingsPage() {
  if (!isWorkspaceConfigured()) return null
  const { actor, store, role } = await openWorkspacePage('/workspace/settings/billing')
  if (!roleAllows(role, 'read-billing')) {
    return (
      <main id="main-content">
        <h1>Plan and credits</h1>
        <p>Your role can’t see plan and credit details.</p>
      </main>
    )
  }
  const billing = await getMongoBillingStore()
  const view = await getBakeryBilling(store, billing, actor)
  return (
    <main id="main-content">
      <h1>Plan and credits</h1>
      <p>See this month’s AI credits, set a spending limit, and buy prepaid packs when you choose to.</p>
      <WorkspaceBillingForm billing={view.billing} />
    </main>
  )
}
