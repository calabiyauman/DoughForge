import { DemoSettingsForm } from '@/components/admin/DemoSettingsForm'
import { adminTitle, requireSiteOwner } from '@/lib/admin/access'
import { adminDb } from '@/lib/admin/database'
import { demoSettings } from '@/lib/demoBooking/settings'

export const dynamic = 'force-dynamic'
export const generateMetadata = () => adminTitle('Demo hours')

// TypeScript's settings here don't know about this yet.
const zones = (Intl as unknown as { supportedValuesOf(kind: 'timeZone'): string[] }).supportedValuesOf('timeZone')

export default async function DemoHoursPage() {
  await requireSiteOwner()
  const settings = await demoSettings(await adminDb())
  return (
    <>
      <p><a href="/admin/demos">← Demos</a></p>
      <h1>Demo hours and settings</h1>
      <p>People can only pick times inside these hours. Changes don’t affect demos that are already booked.</p>
      <DemoSettingsForm settings={settings} timeZones={[...new Set([settings.timeZone, ...zones])]} />
    </>
  )
}
