import { ConnectFirst } from '@/components/workspace/social/ConnectFirst'
import { FacebookPosts } from '@/components/workspace/social/FacebookPosts'
import { bakeryConnections } from '@/lib/connections/server'
import { preparedDrafts } from '@/lib/social/drafts'
import { connectedPage } from '@/lib/social/page'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { libraryPhotos } from '@/lib/workspace/marketing'
import { openWorkspacePage } from '@/lib/workspace/page'

export const dynamic = 'force-dynamic'

export default async function FacebookPage({ searchParams }: { searchParams: { campaign?: string | string[] } }) {
  if (!isWorkspaceConfigured()) return null
  const { snapshot, role } = await openWorkspacePage('/workspace/facebook')
  const owner = roleAllows(role, 'manage-connections')
  const { bakery } = snapshot
  const page = owner ? await connectedPage(await bakeryConnections(), bakery.id) : null
  return (
    <main id="main-content">
      <h1>Facebook posts</h1>
      <p>Edit a draft, review the exact post, then publish or schedule it to your Facebook Page.</p>
      {page ? (
        <FacebookPosts
          bakeryId={bakery.id} page={page} timeZone={bakery.timezone}
          drafts={preparedDrafts(snapshot.campaigns, snapshot.catalog, bakery.name)}
          photos={libraryPhotos(snapshot)}
          start={typeof searchParams.campaign === 'string' ? searchParams.campaign : ''}
        />
      ) : <ConnectFirst owner={owner}>Connect your bakery’s Facebook Page to publish posts from DoughForge.</ConnectFirst>}
    </main>
  )
}
