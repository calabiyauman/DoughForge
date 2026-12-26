import { FirstPartyAnalyticsBeacon } from '@/components/analytics/FirstPartyAnalyticsBeacon'

export const metadata = {
  title: 'Create account | DoughForge',
  description: 'Create a bakery workspace account.',
}

export default function SignUpLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <FirstPartyAnalyticsBeacon path="/sign-up" surface="doughforge" />
      {children}
    </>
  )
}
