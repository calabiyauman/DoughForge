'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useWorkspaceBackend } from '@/components/workspace/backend'
import { PHOTO_TYPES, usePhotoUpload } from '@/components/workspace/marketing/usePhotoUpload'
import type { PageView } from '@/lib/connections/service'
import type { PreparedDraft } from '@/lib/social/drafts'
import { FACEBOOK_IMAGE_TYPES, MAX_POST_LENGTH, SCHEDULE_MAX, SCHEDULE_MIN, type EngagementView, type PostView } from '@/lib/social/rules'
import type { CatalogPhoto } from '@/lib/workspace/types'
import { messageOf, newKey, send, when } from './client'
import { isWaiting, PageTotals, PostStatsLine } from './Engagement'
import { PageAvatar } from './PageAvatar'
import styles from './social.module.css'

const API = '/api/workspace/facebook'

type Review = { key: string; message: string; photoId: string; campaignId: string; scheduleAt: string }

export function FacebookPosts({ bakeryId, page, drafts, photos: initialPhotos, timeZone, start }: {
  bakeryId: string; page: PageView; drafts: PreparedDraft[]; photos: CatalogPhoto[]; timeZone: string; start: string
}) {
  const { photoSrc } = useWorkspaceBackend()
  const upload = usePhotoUpload()
  const first = drafts.find(draft => draft.campaignId && draft.campaignId === start) ?? drafts[0]
  const [photos, setPhotos] = useState(initialPhotos)
  const usable = photos.filter(photo => FACEBOOK_IMAGE_TYPES.includes(photo.contentType))
  const usableId = (id: string) => usable.some(photo => photo.id === id) ? id : ''

  const [source, setSource] = useState(first?.id ?? '')
  const [campaignId, setCampaignId] = useState(first?.campaignId ?? '')
  const [message, setMessage] = useState(first?.message ?? '')
  const [photoId, setPhotoId] = useState(usableId(first?.photoId ?? ''))
  const [later, setLater] = useState(false)
  const [scheduleAt, setScheduleAt] = useState('')
  const [review, setReview] = useState<Review | null>(null)
  const [done, setDone] = useState<PostView | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [engagement, setEngagement] = useState<EngagementView | null>(null)
  const [loadError, setLoadError] = useState('')
  const reviewHeading = useRef<HTMLHeadingElement>(null)

  const load = useCallback(() => {
    setLoadError('')
    send<EngagementView>(API, { bakeryId, action: 'engagement' }).then(setEngagement, failure => setLoadError(messageOf(failure)))
  }, [bakeryId])
  useEffect(load, [load])
  useEffect(() => { if (review) reviewHeading.current?.focus() }, [review])

  function pick(id: string) {
    const draft = drafts.find(entry => entry.id === id)
    setSource(id)
    setCampaignId(draft?.campaignId ?? '')
    setMessage(draft?.message ?? '')
    setPhotoId(usableId(draft?.photoId ?? ''))
    setError('')
  }

  function discard() {
    pick('')
    setLater(false)
    setScheduleAt('')
  }

  async function attach(file: File | undefined) {
    if (!file) return
    setBusy(true)
    setError('')
    try {
      const photo = await upload(file)
      setPhotos(current => [photo, ...current])
      setPhotoId(photo.id)
    } catch (failure) {
      setError(messageOf(failure))
    }
    setBusy(false)
  }

  function check() {
    setDone(null)
    if (!message.trim()) return setError('Write the post text first.')
    let at = ''
    if (later) {
      const time = new Date(scheduleAt).getTime()
      const wait = time - Date.now()
      if (!(wait >= SCHEDULE_MIN && wait <= SCHEDULE_MAX)) return setError('Schedule the post between 10 minutes and 30 days from now.')
      at = new Date(time).toISOString()
    }
    setError('')
    setReview({ key: newKey(), message, photoId, campaignId, scheduleAt: at })
  }

  async function publish() {
    if (!review) return
    setBusy(true)
    setError('')
    try {
      const { post } = await send<{ post: PostView }>(API, { bakeryId, action: 'publish', approved: true, pageId: page.id, ...review })
      setDone(post)
      setReview(null)
      discard()
      load()
    } catch (failure) {
      setError(messageOf(failure))
    }
    setBusy(false)
  }

  return (
    <>
      <section className="card" aria-label="Connected Facebook Page">
        <div className={styles.identity}>
          <PageAvatar name={page.name} picture={page.picture} />
          <div><strong>{page.name}</strong><div className="muted">Connected Facebook Page · <a href="/workspace/connections#facebook">Manage</a></div></div>
        </div>
        {engagement ? <PageTotals engagement={engagement} /> : loadError ? <p className="error" role="alert">{loadError}</p> : <p className="muted" role="status">Loading engagement…</p>}
      </section>

      {done ? (
        <section className="card" role="status">
          <p className="ok"><strong>{done.scheduledFor ? `Scheduled for ${when(done.scheduledFor, timeZone)}.` : `Published to ${page.name}.`}</strong></p>
          <p><a href={done.url} target="_blank" rel="noreferrer">View the post on Facebook</a></p>
        </section>
      ) : null}

      {review ? (
        <section className="card" aria-label="Review post">
          <h2 ref={reviewHeading} tabIndex={-1}>Review your post</h2>
          <p>This exact post will go to <strong>{page.name}</strong>{review.scheduleAt ? <> on <strong>{when(review.scheduleAt, timeZone)}</strong></> : ' as soon as you publish'}.</p>
          <article className={styles.preview}>
            <div className={styles.identity}><PageAvatar name={page.name} picture={page.picture} /><strong>{page.name}</strong></div>
            <p className={styles.text}>{review.message}</p>
            {review.photoId ? <img className={styles.photo} src={photoSrc(review.photoId)} alt="Photo attached to this post" /> : null}
          </article>
          {error ? <p className="error" role="alert">{error}</p> : null}
          <div className={styles.actions}>
            <button type="button" disabled={busy} onClick={publish}>{busy ? 'Sending…' : review.scheduleAt ? 'Schedule' : 'Publish'}</button>
            <button type="button" className="secondary" disabled={busy} onClick={() => { setReview(null); setError('') }}>Back to editing</button>
          </div>
        </section>
      ) : (
        <section className="card" aria-label="Post draft">
          <h2>Post draft <span className={styles.badge}>Draft, not published</span></h2>
          <label>Start from
            <select value={source} disabled={busy} onChange={event => pick(event.target.value)}>
              <option value="">A blank post</option>
              {drafts.map(draft => <option key={draft.id} value={draft.id}>{draft.label}</option>)}
            </select>
          </label>
          <label>Post text
            <textarea rows={7} maxLength={MAX_POST_LENGTH} value={message} disabled={busy} onChange={event => setMessage(event.target.value)} />
          </label>
          <div className={styles.row}>
            <label>Photo
              <select value={photoId} disabled={busy} onChange={event => setPhotoId(event.target.value)}>
                <option value="">No photo</option>
                {usable.map((photo, index) => <option key={photo.id} value={photo.id}>{photo.caption || `Photo ${usable.length - index}`}</option>)}
              </select>
            </label>
            <label>Upload a photo
              <input type="file" accept={PHOTO_TYPES} disabled={busy} onChange={event => { void attach(event.target.files?.[0]); event.target.value = '' }} />
            </label>
          </div>
          {photoId ? <img className={styles.photo} src={photoSrc(photoId)} alt="Photo attached to this draft" /> : null}
          <fieldset className={styles.timing}>
            <legend>When</legend>
            <label className="agree"><input type="radio" name="when" checked={!later} disabled={busy} onChange={() => setLater(false)} /><span>Publish now</span></label>
            <label className="agree"><input type="radio" name="when" checked={later} disabled={busy} onChange={() => setLater(true)} /><span>Schedule for later</span></label>
            {later ? (
              <label>Date and time (your device’s time zone)
                <input type="datetime-local" value={scheduleAt} disabled={busy} onChange={event => setScheduleAt(event.target.value)} />
              </label>
            ) : null}
          </fieldset>
          {error ? <p className="error" role="alert">{error}</p> : null}
          <div className={styles.actions}>
            <button type="button" disabled={busy} onClick={check}>{later ? 'Review and schedule' : 'Review and publish'}</button>
            <button type="button" className="secondary" disabled={busy} onClick={discard}>Discard draft</button>
          </div>
        </section>
      )}

      <section className="card" aria-label="Your Facebook posts">
        <h2>Posts from DoughForge</h2>
        {engagement && !engagement.posts.length ? <p className="muted">Posts you publish here show up with their reactions, comments and shares.</p> : null}
        <ul className={styles.list}>
          {engagement?.posts.map(post => <SentPost key={post.id} post={post} bakeryId={bakeryId} pageId={page.id} timeZone={timeZone} changed={load} />)}
        </ul>
      </section>
    </>
  )
}

function SentPost({ post, bakeryId, pageId, timeZone, changed }: { post: PostView; bakeryId: string; pageId: string; timeZone: string; changed: () => void }) {
  const { photoSrc } = useWorkspaceBackend()
  const [mode, setMode] = useState<'view' | 'edit' | 'delete'>('view')
  const [text, setText] = useState(post.message)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function act(action: 'edit' | 'delete') {
    setBusy(true)
    setError('')
    try {
      await send(API, { bakeryId, action, approved: true, pageId, id: post.id, message: text })
      setMode('view')
      changed()
    } catch (failure) {
      setError(messageOf(failure))
    }
    setBusy(false)
  }

  return (
    <li>
      {mode === 'edit' ? (
        <label>Updated post text
          <textarea rows={5} maxLength={MAX_POST_LENGTH} value={text} disabled={busy} onChange={event => setText(event.target.value)} />
        </label>
      ) : <p className={styles.text}>{post.message}</p>}
      {post.photoId ? <img className={styles.thumb} src={photoSrc(post.photoId)} alt="" /> : null}
      <PostStatsLine post={post} timeZone={timeZone} />
      {error ? <p className="error" role="alert">{error}</p> : null}
      <div className={styles.actions}>
        {mode === 'view' ? (
          <>
            {!isWaiting(post) ? <a href={post.url} target="_blank" rel="noreferrer">View on Facebook</a> : null}
            <button type="button" className="secondary" onClick={() => { setText(post.message); setMode('edit') }}>Edit</button>
            <button type="button" className="secondary" onClick={() => setMode('delete')}>Delete</button>
          </>
        ) : null}
        {mode === 'edit' ? <button type="button" disabled={busy || !text.trim()} onClick={() => act('edit')}>{busy ? 'Saving…' : 'Update on Facebook'}</button> : null}
        {mode === 'delete' ? <button type="button" disabled={busy} onClick={() => act('delete')}>{busy ? 'Deleting…' : 'Delete from Facebook'}</button> : null}
        {mode !== 'view' ? <button type="button" className="secondary" disabled={busy} onClick={() => { setMode('view'); setError('') }}>Cancel</button> : null}
      </div>
    </li>
  )
}
