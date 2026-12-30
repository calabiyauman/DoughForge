import type { PostStats } from '@/lib/connections/meta'
import { requireConnectionRole, withPage, type Connections, type PageAccess } from '@/lib/connections/service'
import { ProviderError } from '@/lib/connections/types'
import { WorkspaceError, WorkspaceNotFoundError, WorkspaceValidationError } from '@/lib/workspace/errors'
import type { WorkspaceStore } from '@/lib/workspace/store'
import type { WorkspaceActor } from '@/lib/workspace/types'
import { FACEBOOK_IMAGE_TYPES, MAX_POST_LENGTH, postLink, SCHEDULE_MAX, SCHEDULE_MIN, type EngagementView, type PostView } from './rules'
import type { FacebookPost, SocialStore } from './store'

export interface Social {
  workspace: WorkspaceStore
  connections: Connections
  store: SocialStore
  actor: WorkspaceActor
  bakeryId: string
}

// Posting and replying as the bakery is the owner's decision.
export async function openSocial(workspace: WorkspaceStore, connections: Connections, actor: WorkspaceActor | null, bakeryId?: string): Promise<Social> {
  const membership = await requireConnectionRole(workspace, actor, bakeryId, 'manage-connections')
  if (!actor || !connections.social) throw new WorkspaceError(503, 'connection_unavailable', 'Facebook connections aren’t available yet.')
  return { workspace, connections, store: connections.social, actor, bakeryId: membership.bakeryId }
}

export function onPage<T>(social: Social, work: (access: PageAccess) => Promise<T>, pageId?: string): Promise<T> {
  return withPage(social.connections, social.bakeryId, social.actor.userId, work, pageId)
}

export function approvalKey(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9-]{16,64}$/.test(value)) throw new WorkspaceValidationError(['Review this again before sending it.'])
  return value
}

export function requireApproval(input: Record<string, unknown>) {
  if (input.approved !== true) throw new WorkspaceValidationError(['Approve the exact content before sending it.'])
}

export const field = (input: Record<string, unknown>, key: string): string => typeof input[key] === 'string' ? input[key] as string : ''

function postText(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) throw new WorkspaceValidationError(['Write the post text first.'])
  if (value.length > MAX_POST_LENGTH) throw new WorkspaceValidationError([`Keep the post under ${MAX_POST_LENGTH.toLocaleString('en-US')} characters.`])
  return value
}

function scheduleOf(value: unknown, now: number): Date | null {
  if (value === undefined || value === null || value === '') return null
  const at = typeof value === 'string' ? new Date(value) : new Date(NaN)
  const wait = at.getTime() - now
  if (!(wait >= SCHEDULE_MIN && wait <= SCHEDULE_MAX)) throw new WorkspaceValidationError(['Schedule the post between 10 minutes and 30 days from now.'])
  return at
}

export function postView(post: FacebookPost): PostView {
  return {
    id: post._id, message: post.message, photoId: post.photoId, url: postLink(post.postId),
    scheduledFor: post.scheduledFor?.toISOString() ?? null, createdAt: post.createdAt.toISOString(),
  }
}

export async function publishPost(social: Social, input: Record<string, unknown>): Promise<PostView> {
  requireApproval(input)
  const { bakeryId, store, workspace } = social
  const _id = `${bakeryId}:${approvalKey(input.key)}`
  const message = postText(input.message)
  const photoId = field(input, 'photoId')
  const campaignId = field(input, 'campaignId')
  const scheduledFor = scheduleOf(input.scheduleAt, Date.now())
  let image: { bytes: Uint8Array; contentType: string } | undefined
  if (photoId) {
    const found = await workspace.getPhotoBytes(photoId)
    if (!found || found.photo.bakeryId !== bakeryId) throw new WorkspaceValidationError(['Choose a photo from your library.'])
    if (!FACEBOOK_IMAGE_TYPES.includes(found.photo.contentType)) throw new WorkspaceValidationError(['Facebook accepts JPEG or PNG photos. Upload this photo again to convert it.'])
    image = { bytes: found.bytes, contentType: found.photo.contentType }
  }
  if (campaignId && !(await workspace.listCampaigns(bakeryId)).some(campaign => campaign.id === campaignId)) throw new WorkspaceValidationError(['That campaign no longer exists.'])

  return onPage(social, async ({ facebook, page, token }) => {
    const post: FacebookPost = {
      _id, bakeryId, pageId: page.id, postId: '', message, photoId, campaignId, scheduledFor, approvedBy: social.actor.userId, createdAt: new Date(),
    }
    if (!await store.claimPost(post)) {
      const earlier = await store.post(bakeryId, _id)
      if (earlier?.postId) return postView(earlier)
      throw new WorkspaceError(409, 'post_in_progress', 'This post was already sent to Facebook. Check your Page before trying again.')
    }
    try {
      post.postId = await facebook.publish(page.id, token, { message, ...(image && { image }), ...(scheduledFor && { scheduleAt: scheduledFor }) })
    } catch (error) {
      // After a timeout Facebook may still have posted it, so the claim stays to prevent a second copy.
      if (!(error instanceof ProviderError && error.kind === 'unavailable')) await store.removePost(bakeryId, _id)
      throw error
    }
    await store.updatePost(bakeryId, _id, { postId: post.postId })
    return postView(post)
  }, field(input, 'pageId'))
}

async function ownPost(social: Social, id: unknown, pageId: string): Promise<FacebookPost> {
  const post = typeof id === 'string' ? await social.store.post(social.bakeryId, id) : null
  if (!post?.postId || post.pageId !== pageId) throw new WorkspaceNotFoundError('That post isn’t in DoughForge anymore.')
  return post
}

export async function editPost(social: Social, input: Record<string, unknown>): Promise<PostView> {
  requireApproval(input)
  const message = postText(input.message)
  return onPage(social, async ({ facebook, page, token }) => {
    const post = await ownPost(social, input.id, page.id)
    await facebook.editPost(post.postId, token, message)
    await social.store.updatePost(social.bakeryId, post._id, { message })
    return postView({ ...post, message })
  }, field(input, 'pageId'))
}

export async function deletePost(social: Social, input: Record<string, unknown>): Promise<void> {
  requireApproval(input)
  await onPage(social, async ({ facebook, page, token }) => {
    const post = await ownPost(social, input.id, page.id)
    await facebook.deletePost(post.postId, token).catch(error => {
      if (!(error instanceof ProviderError && error.part === 'missing')) throw error
    })
    await social.store.removePost(social.bakeryId, post._id)
  }, field(input, 'pageId'))
}

// Reads engagement only for the chosen Page and the posts DoughForge published there.
export async function readEngagement(social: Social, limit = 20): Promise<EngagementView> {
  return onPage(social, async ({ facebook, page, token }) => {
    const posts = (await social.store.posts(social.bakeryId, limit)).filter(post => post.pageId === page.id)
    const stats = await facebook.pageStats(page.id, token)
    const each = await Promise.all(posts.map(async (post, index) => {
      if (index >= 10) return { ...postView(post), stats: null }
      const found: PostStats | null = await facebook.postStats(post.postId, token).catch(error => {
        if (error instanceof ProviderError && error.kind !== 'rejected') return null
        throw error
      })
      return { ...postView(post), stats: found }
    }))
    return { ...stats, posts: each }
  })
}
