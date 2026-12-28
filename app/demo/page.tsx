import { FirstPartyAnalyticsBeacon } from '@/components/analytics/FirstPartyAnalyticsBeacon'
import { DemoWorkspace } from '@/components/demo/DemoWorkspace'
import { openEarlyAccess } from '@/lib/earlyAccess/gate'

export const metadata = {
  title: 'Demo | DoughForge',
  description: 'Try the DoughForge bakery workspace with sample data. Plan posts, check baking trends, manage orders and stock, and read sales reports, with no account needed.',
}

export default function DemoPage() {
  return (
    <>
      <FirstPartyAnalyticsBeacon path="/demo" surface="doughforge" />
      <DemoWorkspace earlyAccess={openEarlyAccess()} />
    </>
  )
}
