import { WorkspaceBakeryDeletionForm } from '@/components/workspace/WorkspaceBakeryDeletionForm'
import { WorkspaceBakeryRestoreForm } from '@/components/workspace/WorkspaceBakeryRestoreForm'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { openWorkspacePage } from '@/lib/workspace/page'

export const dynamic = 'force-dynamic'

export default async function BackupPage() {
  if (!isWorkspaceConfigured()) return null
  const { snapshot, role } = await openWorkspacePage('/workspace/settings/backup')
  const { slug } = snapshot.bakery.storefront
  if (!roleAllows(role, 'export-bakery')) {
    return <main id="main-content"><h1>Backup and deletion</h1><p>Only owners and managers can back up this bakery.</p></main>
  }
  return (
    <main id="main-content">
      <h1>Backup and deletion</h1>
      <div className="card">
        <h2>Download a backup</h2>
        <p>One file with your bakery’s records. People’s private assistant chats aren’t in it. It does include customer details, so keep it somewhere safe.</p>
        <p><a href="/api/workspace/export">Download backup</a></p>
      </div>
      {roleAllows(role, 'preview-restore-bakery') ? (
        <details>
          <summary>Restore from a backup</summary>
          <WorkspaceBakeryRestoreForm bakerySlug={slug} canPreview canRestore={roleAllows(role, 'restore-bakery')} />
        </details>
      ) : null}
      <details>
        <summary>Delete this bakery</summary>
        <div className="card danger-zone">
          <WorkspaceBakeryDeletionForm bakerySlug={slug} canDelete={roleAllows(role, 'delete-bakery')} />
        </div>
      </details>
    </main>
  )
}
