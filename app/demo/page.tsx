import { FirstPartyAnalyticsBeacon } from '@/components/analytics/FirstPartyAnalyticsBeacon'
import { DemoWorkspace } from '@/components/demo/DemoWorkspace'
import { openEarlyAccess } from '@/lib/earlyAccess/gate'

export const metadata = {
  title: 'Workspace demo | DoughForge',
  description: 'Explore the sample bakery workspace: recipes, product costs, marketing campaigns, orders, stock and sales reports, with no account needed.',
}

export default function DemoPage() {
  return (
    <>
      <FirstPartyAnalyticsBeacon path="/demo" surface="doughforge" />
      <DemoWorkspace earlyAccess={openEarlyAccess()} />
    </>
  )
}
