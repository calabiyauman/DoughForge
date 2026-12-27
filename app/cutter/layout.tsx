import { FirstPartyAnalyticsBeacon } from '@/components/analytics/FirstPartyAnalyticsBeacon'

export const metadata = {
  title: 'Cookie cutter | DoughForge',
  description: 'Design custom cookie cutters for 3D printing with real-time preview',
}

export default function CutterLayout({ children }: { children: React.ReactNode }) {
  return <><FirstPartyAnalyticsBeacon path="/cutter" surface="doughforge" />{children}</>
}
