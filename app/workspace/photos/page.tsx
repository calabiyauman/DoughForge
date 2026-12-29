import { TrendIdeas } from '@/components/workspace/ideas/TrendIdeas'
import { PhotoLibrary } from '@/components/workspace/marketing/PhotoLibrary'
import { roleAllows } from '@/lib/workspace/authorization'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { libraryPhotos } from '@/lib/workspace/marketing'
import { openWorkspacePage } from '@/lib/workspace/page'

export const dynamic = 'force-dynamic'

export default async function PhotosPage() {
  if (!isWorkspaceConfigured()) return null
  const { snapshot, role } = await openWorkspacePage('/workspace/photos')
  const photos = libraryPhotos(snapshot)
  return (
    <main id="main-content">
      <h1>Photos</h1>
      <p>Your own pictures, ready to use in posts and on products.</p>
      <div className="card">
        <PhotoLibrary
          photos={photos} campaigns={snapshot.campaigns} catalog={snapshot.catalog}
          userId={snapshot.membership.userId} canChangeAll={roleAllows(role, 'write-catalog')}
        />
      </div>
      {!photos.length && roleAllows(role, 'add-photos') ? <TrendIdeas purpose="photo" title="Create an image" intro="Your assistant can make an image for a post, and you can save it here." /> : null}
    </main>
  )
}
