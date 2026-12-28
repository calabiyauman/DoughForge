'use client'

import { useState, type FormEvent } from 'react'
import { FormHeading } from '@/components/workspace/FormHeading'
import { useSave } from '@/components/workspace/useSave'
import { channelLabel, planOf, writePosts } from '@/lib/workspace/marketing'
import { MARKETING_CHANNEL_CAPS } from '@/lib/workspace/marketingDrafts'
import { CAMPAIGN_CHANNELS, type Campaign, type CampaignChannel, type CampaignPlan, type CampaignPost, type CatalogPhoto } from '@/lib/workspace/types'
import { PhotoPicker } from './PhotoPicker'
import styles from './marketing.module.css'

export type CampaignFields = CampaignPlan & { title: string; detail: string }

export function fieldsOf(campaign?: Campaign): CampaignFields {
  return { ...planOf(campaign ?? {}), title: campaign?.title ?? '', detail: campaign?.detail ?? '' }
}

const EMPTY: CampaignPost = { subject: '', body: '' }

export function CampaignEditor({ campaign, initial, bakery, photos, canApprove, onPhoto, onSaved, onCancel }: {
  // Null for a new one.
  campaign: Campaign | null
  initial: CampaignFields
  bakery: string
  photos: CatalogPhoto[]
  canApprove: boolean
  onPhoto: (photo: CatalogPhoto) => void
  onSaved: (campaign: Campaign) => void
  onCancel: () => void
}) {
  const { save, pending, error } = useSave()
  const [draft, setDraft] = useState(initial)
  // Kept after a first save, so a failed approval doesn't save a second copy.
  const [id, setId] = useState(campaign?.id ?? '')
  const set = (changes: Partial<CampaignFields>) => setDraft((current) => ({ ...current, ...changes }))

  function setPost(channel: CampaignChannel, changes: Partial<CampaignPost>) {
    setDraft((current) => ({ ...current, posts: { ...current.posts, [channel]: { ...EMPTY, ...current.posts[channel], ...changes } } }))
  }

  function fillIn() {
    const channels = draft.channels.length ? draft.channels : [...CAMPAIGN_CHANNELS]
    if (channels.some((channel) => draft.posts[channel]?.body) && !window.confirm('Replace the text you have now?')) return
    set({ channels, posts: { ...draft.posts, ...writePosts({ title: draft.title.trim(), detail: draft.detail.trim(), plan: draft, bakery }) } })
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const approve = ((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value === 'approve'
    const posts = Object.fromEntries(draft.channels.flatMap((channel) => draft.posts[channel] ? [[channel, draft.posts[channel]]] : []))
    const body = { ...draft, posts }
    const saved = await (id
      ? save<{ campaign: Campaign }>('PATCH', `/api/workspace/campaigns/${id}`, body)
      : save<{ campaign: Campaign }>('POST', '/api/workspace/campaigns', body))
    if (!saved) return
    setId(saved.campaign.id)
    if (!approve) return onSaved(saved.campaign)
    const approved = await save<{ campaign: Campaign }>('POST', `/api/workspace/campaigns/${saved.campaign.id}/approve`, {})
    if (approved) onSaved(approved.campaign)
  }

  return (
    <form id="manual-draft" onSubmit={onSubmit}>
      <FormHeading>{campaign ? `Edit ${campaign.title}` : 'Write your own draft'}</FormHeading>
      {campaign?.status === 'approved' ? <p>This one is approved. Saving a change turns it back into a draft{canApprove ? '' : ' until an owner or manager approves it again'}.</p> : null}
      <label>Title<input value={draft.title} maxLength={120} placeholder="Weekend cinnamon rolls" onChange={(event) => set({ title: event.target.value })} required /></label>
      <div className="row">
        <label>Day to post<input type="date" value={draft.plannedOn} onChange={(event) => set({ plannedOn: event.target.value })} /></label>
        <label>Time<input type="time" value={draft.plannedTime} onChange={(event) => set({ plannedTime: event.target.value })} /></label>
      </div>
      <label>What should customers know?<textarea value={draft.detail} maxLength={2000} rows={4} placeholder="What makes this batch special, and when to order by" onChange={(event) => set({ detail: event.target.value })} /></label>
      <div className="row">
        <label>Price<input value={draft.price} maxLength={80} placeholder="$15 a dozen" onChange={(event) => set({ price: event.target.value })} /></label>
        <label>Pickup<input value={draft.pickup} maxLength={160} placeholder="Main Street, Saturday from 8" onChange={(event) => set({ pickup: event.target.value })} /></label>
      </div>
      <label>Link to order<input type="url" value={draft.link} maxLength={500} placeholder="https://" onChange={(event) => set({ link: event.target.value })} /></label>
      <PhotoPicker photos={photos} value={draft.photoId} onChange={(photoId) => set({ photoId })} onUpload={onPhoto} />
      <fieldset className={styles.picker}>
        <legend>Where will you share it?</legend>
        <div className={styles.channels}>
          {CAMPAIGN_CHANNELS.map((channel) => (
            <label key={channel} className="agree">
              <input
                type="checkbox" checked={draft.channels.includes(channel)}
                onChange={(event) => set({ channels: CAMPAIGN_CHANNELS.filter((entry) => entry === channel ? event.target.checked : draft.channels.includes(entry)) })}
              />
              {channelLabel(channel)}
            </label>
          ))}
        </div>
        <button type="button" className="secondary" disabled={!draft.title.trim()} onClick={fillIn}>Fill in the text for me</button>
      </fieldset>
      {draft.channels.map((channel) => {
        const post = draft.posts[channel] ?? EMPTY
        return (
          <div key={channel} className={styles.post}>
            {channel === 'email' ? <label>Email subject<input value={post.subject} maxLength={120} onChange={(event) => setPost(channel, { subject: event.target.value })} /></label> : null}
            <label>{channelLabel(channel)} text<textarea value={post.body} maxLength={MARKETING_CHANNEL_CAPS[channel]} rows={5} onChange={(event) => setPost(channel, { body: event.target.value })} /></label>
          </div>
        )
      })}
      {error ? <p role="alert" className="error">{error}</p> : null}
      <div className="buttons">
        <button type="submit" value="draft" disabled={pending}>{pending ? 'Saving…' : 'Save draft'}</button>
        {canApprove ? <button type="submit" value="approve" className="secondary" disabled={pending}>Save and approve</button> : null}
        <button type="button" className="secondary" disabled={pending} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}
