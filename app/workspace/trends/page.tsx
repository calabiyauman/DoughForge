import { WorkspaceTrends } from '@/components/trends/WorkspaceTrends'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { openWorkspacePage } from '@/lib/workspace/page'
import { calendarDateInTimeZone } from '@/lib/workspace/service'

export const dynamic = 'force-dynamic'

export default async function TrendsPage() {
  if (!isWorkspaceConfigured()) return null
  const { snapshot, role } = await openWorkspacePage('/workspace/trends')
  return (
    <main id="main-content">
      <WorkspaceTrends ideas={snapshot.ideas} today={calendarDateInTimeZone(new Date(), snapshot.bakery.timezone)} canEdit={roleAllows(role, 'update-bakery')} />
    </main>
  )
}
