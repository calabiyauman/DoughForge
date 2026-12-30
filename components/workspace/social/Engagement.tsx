'use client'

import { useEffect, useState } from 'react'
import type { PageView } from '@/lib/connections/service'
import type { EngagementView, PostView } from '@/lib/social/rules'
import { messageOf, send, when } from './client'
import { PageAvatar } from './PageAvatar'
import styles from './social.module.css'

const shown = (value: number | null | undefined) => value == null ? '–' : value.toLocaleString('en-US')

export function isWaiting(post: PostView): boolean {
  return !!post.scheduledFor && (post.stats ? !post.stats.published : Date.parse(post.scheduledFor) > Date.now())
}

export function PostStatsLine({ post, timeZone }: { post: PostView; timeZone: string }) {
  if (isWaiting(post) && post.scheduledFor) return <span className="muted">Scheduled for {when(post.scheduledFor, timeZone)}</span>
  if (!post.stats) return <span className="muted">Published {when(post.scheduledFor ?? post.createdAt, timeZone)}</span>
  return (
    <span className={styles.stats}>
      <span><strong>{shown(post.stats.reactions)}</strong> reactions</span>
      <span><strong>{shown(post.stats.comments)}</strong> comments</span>
      <span><strong>{shown(post.stats.shares)}</strong> shares</span>
    </span>
  )
}

export function PageTotals({ engagement }: { engagement: EngagementView }) {
  const live = engagement.posts.filter(post => post.stats?.published)
  const sum = (key: 'reactions' | 'comments' | 'shares') => live.reduce((total, post) => total + (post.stats?.[key] ?? 0), 0)
  return (
    <dl className={styles.totals}>
      <div><dt>Followers</dt><dd>{shown(engagement.followers)}</dd></div>
      <div><dt>Page likes</dt><dd>{shown(engagement.likes)}</dd></div>
      <div><dt>Reactions</dt><dd>{shown(sum('reactions'))}</dd></div>
      <div><dt>Comments</dt><dd>{shown(sum('comments'))}</dd></div>
      <div><dt>Shares</dt><dd>{shown(sum('shares'))}</dd></div>
    </dl>
  )
}

export function FacebookSummary({ bakeryId, page, timeZone, unread }: { bakeryId: string; page: PageView; timeZone: string; unread: number }) {
  const [engagement, setEngagement] = useState<EngagementView | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    send<EngagementView>('/api/workspace/facebook', { bakeryId, action: 'engagement', summary: true })
      .then(data => { if (active) setEngagement(data) }, failure => { if (active) setError(messageOf(failure)) })
    return () => { active = false }
  }, [bakeryId])

  return (
    <section className="card" aria-label="Facebook engagement">
      <div className={styles.identity}>
        <PageAvatar name={page.name} picture={page.picture} />
        <div>
          <h2 className={styles.flush}>{page.name}</h2>
          <span className="muted">Facebook engagement</span>
        </div>
      </div>
      {error ? <p className="error" role="alert">{error}</p> : null}
      {!engagement && !error ? <p className="muted" role="status">Loading Facebook engagement…</p> : null}
      {engagement ? (
        <>
          <PageTotals engagement={engagement} />
          {engagement.posts.length ? (
            <ul className={styles.list}>
              {engagement.posts.map(post => (
                <li key={post.id}>
                  <span className={styles.clip}>{post.message}</span>
                  <PostStatsLine post={post} timeZone={timeZone} />
                </li>
              ))}
            </ul>
          ) : <p className="muted">Reactions, comments and shares appear here after you publish a post from DoughForge.</p>}
        </>
      ) : null}
      <p>
        <a href="/workspace/facebook">Facebook posts</a>
        {page.messaging ? <> · <a href="/workspace/inbox">Inbox{unread ? ` (${unread} new)` : ''}</a></> : null}
      </p>
    </section>
  )
}
