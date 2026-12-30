import { socialAction } from '@/lib/social/http'
import { deletePost, editPost, publishPost, readEngagement } from '@/lib/social/posts'
import { WorkspaceValidationError } from '@/lib/workspace/errors'
import { requireWorkspaceActor } from '@/lib/workspace/session'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function POST(request: Request) {
  return socialAction(request, () => requireWorkspaceActor(), async (social, input) => {
    switch (input.action) {
      case 'engagement': return readEngagement(social, input.summary === true ? 3 : 20)
      case 'publish': return { post: await publishPost(social, input) }
      case 'edit': return { post: await editPost(social, input) }
      case 'delete': await deletePost(social, input); return { deleted: true }
      default: throw new WorkspaceValidationError(['Choose what to do with this post.'])
    }
  })
}
