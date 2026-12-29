'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useWorkspaceBackend } from '@/components/workspace/backend'
import { FormHeading } from '@/components/workspace/FormHeading'
import { CampaignEditor, fieldsOf, type CampaignFields } from '@/components/workspace/marketing/CampaignEditor'
import { CopyButton } from '@/components/workspace/marketing/CopyButton'
import styles from '@/components/workspace/marketing/marketing.module.css'
import { useSave } from '@/components/workspace/useSave'
import { readCampaignStart } from '@/lib/workspace/campaignLinks'
import { byPlannedDate, channelLabel, planOf, topicDraft, whenLabel } from '@/lib/workspace/marketing'
import type { Campaign, CatalogItem, CatalogPhoto } from '@/lib/workspace/types'

type Mode =
  | { view: 'list' }
  | { view: 'product'; carry: Partial<CampaignFields> }
  | { view: 'topic'; carry: Partial<CampaignFields> }
  | { view: 'edit'; campaign: Campaign | null; fields: CampaignFields }

const FILTERS = [['all', 'All'], ['draft', 'Drafts'], ['approved', 'Approved']] as const
type Filter = (typeof FILTERS)[number][0]

// What's coming up first, then campaigns with no day, then what's already past.
function inOrder(campaigns: Campaign[], today: string): Campaign[] {
  const day = (campaign: Campaign) => planOf(campaign).plannedOn
  return [
    ...campaigns.filter((campaign) => day(campaign) >= today).sort(byPlannedDate),
    ...campaigns.filter((campaign) => !day(campaign)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    ...campaigns.filter((campaign) => day(campaign) && day(campaign) < today).sort((a, b) => byPlannedDate(b, a)),
  ]
}

export function WorkspaceCampaignForm({ campaigns, catalog, photos, bakery, today, userId, canApprove, productsHref }: {
  campaigns: Campaign[]
  catalog: CatalogItem[]
  photos: CatalogPhoto[]
  bakery: string
  today: string
  userId: string
  canApprove: boolean
  productsHref: string
}) {
  const { link, photoSrc } = useWorkspaceBackend()
  const { save, pending, error, setError } = useSave()
  const [items, setItems] = useState(campaigns)
  const [pictures, setPictures] = useState(photos)
  const [mode, setMode] = useState<Mode>({ view: 'list' })
  const [opened, setOpened] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [status, setStatus] = useState('')
  const [chosen, setChosen] = useState('')
  const [ownerNote, setOwnerNote] = useState('')
  const [topic, setTopic] = useState('')
  const message = useRef<HTMLParagraphElement>(null)
  const product = catalog.find(({ id }) => id === chosen) ?? catalog[0]

  // Links from the calendar, photos, trends and older pages say what to open.
  useEffect(() => {
    const { search, hash, pathname } = window.location
    const start = readCampaignStart({ search, hash })
    if (hash === '#manual-draft') setMode({ view: 'edit', campaign: null, fields: fieldsOf() })
    if (!start) return
    window.history.replaceState(null, '', pathname + hash.split('?')[0])
    const found = campaigns.find(({ id }) => id === (start.edit ?? start.open))
    if (start.open || start.edit) {
      if (found && start.edit) setMode({ view: 'edit', campaign: found, fields: fieldsOf(found) })
      else if (found) setOpened(found.id)
      else setStatus('That campaign was deleted.')
      return
    }
    const carry: Partial<CampaignFields> = {
      ...(start.date && { plannedOn: start.date }), ...(start.photo && { photoId: start.photo }),
      ...(start.topic && { topic: start.topic }), ...(start.title && { title: start.title }),
    }
    if (start.title && start.topic) {
      setMode({ view: 'edit', campaign: null, fields: topicDraft({ title: start.title, detail: '', plan: carry, bakery }) })
      return
    }
    const named = start.title || start.photo
    setMode(named ? { view: 'edit', campaign: null, fields: { ...fieldsOf(), ...carry } } : { view: catalog.length ? 'product' : 'topic', carry })
    // Only when the page opens. Later changes come from this form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (opened) document.getElementById(`campaign-${opened}`)?.querySelector('summary')?.focus()
  }, [opened])

  function show(next: Mode) {
    setError('')
    setStatus('')
    setMode(next)
  }

  function done(text: string) {
    setMode({ view: 'list' })
    setStatus(text)
    // The button that had focus is gone.
    requestAnimationFrame(() => message.current?.focus())
  }

  function keep(campaign: Campaign) {
    setItems((current) => current.some(({ id }) => id === campaign.id) ? current.map((entry) => entry.id === campaign.id ? campaign : entry) : [campaign, ...current])
  }

  async function onGenerate(event: FormEvent) {
    event.preventDefault()
    if (!product || mode.view !== 'product') return
    const result = await save<{ campaign: Campaign }>('POST', '/api/workspace/campaigns/generate', { catalogItemId: product.id, ownerNote })
    if (!result) return
    keep(result.campaign)
    setOwnerNote('')
    show({ view: 'edit', campaign: result.campaign, fields: { ...fieldsOf(result.campaign), ...mode.carry } })
  }

  async function approve(campaign: Campaign) {
    const result = await save<{ campaign: Campaign }>('POST', `/api/workspace/campaigns/${campaign.id}/approve`, {})
    if (!result) return
    keep(result.campaign)
    done(`${campaign.title} is approved. Copy the text when you’re ready to post it.`)
  }

  async function remove(campaign: Campaign) {
    if (!window.confirm(`Delete ${campaign.title}? This can’t be undone.`)) return
    if (!await save('DELETE', `/api/workspace/campaigns/${campaign.id}`)) return
    setItems((current) => current.filter(({ id }) => id !== campaign.id))
    done(`${campaign.title} deleted.`)
  }

  const problem = error ? <p role="alert" className="error">{error}</p> : null
  if (mode.view === 'edit') {
    return (
      <CampaignEditor
        key={mode.campaign?.id ?? 'new'} campaign={mode.campaign} initial={mode.fields} bakery={bakery} photos={pictures}
        canApprove={canApprove} onPhoto={(photo) => setPictures((current) => [photo, ...current])}
        onCancel={() => done('')}
        onSaved={(campaign) => {
          keep(campaign)
          done(`${campaign.title} saved${campaign.plannedOn ? ` for ${whenLabel(planOf(campaign), today)}` : ''}.`)
        }}
      />
    )
  }
  if (mode.view === 'topic') {
    const create = (event: FormEvent) => {
      event.preventDefault()
      if (!topic.trim()) return
      show({ view: 'edit', campaign: null, fields: topicDraft({ title: topic, detail: ownerNote, plan: mode.carry, bakery }) })
      setTopic('')
      setOwnerNote('')
    }
    return (
      <form onSubmit={create}>
        <FormHeading>New draft from a topic</FormHeading>
        <p>Name anything you want to talk about. We’ll fill in a Facebook post, an Instagram post and an email for you to edit.</p>
        <label>Topic<input value={topic} maxLength={100} required placeholder="Weekend cinnamon rolls" onChange={(event) => setTopic(event.target.value)} /></label>
        <label>What makes this special?<textarea value={ownerNote} maxLength={1500} onChange={(event) => setOwnerNote(event.target.value)} rows={2} placeholder="For example, we picked the berries this morning." /></label>
        <div className="buttons">
          <button type="submit" disabled={!topic.trim()}>Create draft</button>
          <button type="button" className="secondary" onClick={() => show({ view: 'edit', campaign: null, fields: { ...fieldsOf(), ...mode.carry } })}>Write my own instead</button>
          <button type="button" className="secondary" onClick={() => done('')}>Cancel</button>
        </div>
      </form>
    )
  }
  if (mode.view === 'product') {
    return (
      <form onSubmit={onGenerate}>
        <FormHeading>New draft from a product</FormHeading>
        <p>We fill in a Facebook post, an Instagram post and an email from the product’s details. You can change anything next.</p>
        <label>Product
          <select value={product?.id} onChange={(event) => setChosen(event.target.value)} required>
            {catalog.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        {product?.photoId ? <img src={photoSrc(product.photoId)} alt={product.name} className="thumb" /> : null}
        {product ? <p>{product.name} · ${(product.priceCents / 100).toFixed(2)} · {product.leadTimeHours} hours of notice</p> : null}
        <label>What makes this special today?<textarea value={ownerNote} onChange={(event) => setOwnerNote(event.target.value)} rows={2} placeholder="For example, we picked the berries this morning." /></label>
        {problem}
        <div className="buttons">
          <button type="submit" disabled={pending || !product}>{pending ? 'Writing…' : 'Create draft'}</button>
          <button type="button" className="secondary" disabled={pending} onClick={() => show({ view: 'topic', carry: mode.carry })}>Use any topic instead</button>
          <button type="button" className="secondary" disabled={pending} onClick={() => show({ view: 'edit', campaign: null, fields: { ...fieldsOf(), ...mode.carry } })}>Write my own instead</button>
          <button type="button" className="secondary" disabled={pending} onClick={() => done('')}>Cancel</button>
        </div>
      </form>
    )
  }

  const waiting = items.filter((campaign) => campaign.status === 'draft').length
  const shown = inOrder(items, today).filter((campaign) => filter === 'all' || campaign.status === filter)
  return (
    <div>
      <div className="toolbar">
        <p role="status" ref={message} tabIndex={-1} className={`${status ? 'ok' : 'muted'} form-title`}>
          {status || (waiting ? `${waiting} ${waiting === 1 ? 'draft' : 'drafts'} not approved yet` : items.length ? 'No drafts waiting' : '')}
        </p>
        <button type="button" onClick={() => show({ view: catalog.length ? 'product' : 'topic', carry: {} })}>New draft</button>
      </div>
      {problem}
      {items.length === 0 ? (
        <div className="empty-state">
          <h2>No campaigns yet</h2>
          {catalog.length ? <p>Pick a product and we’ll fill in a post and an email for you to edit.</p>
            : <p>Start with any topic and we’ll fill in a post and an email for you to edit. You can also <a href={productsHref}>add a product</a> to build drafts from.</p>}
        </div>
      ) : null}
      {waiting && waiting < items.length ? (
        <div className={styles.filters} role="group" aria-label="Show">
          {FILTERS.map(([value, label]) => <button key={value} type="button" className="secondary" aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}
        </div>
      ) : null}
      <ul id="saved-drafts" className={`rows ${styles.campaigns}`}>
        {shown.map((campaign) => {
          const plan = planOf(campaign)
          const posts = plan.channels.flatMap((channel) => plan.posts[channel]?.body ? [{ channel, ...plan.posts[channel] }] : [])
          const mine = campaign.status === 'draft' && campaign.createdBy === userId
          return (
            <li key={campaign.id} id={`campaign-${campaign.id}`}>
              <details open={campaign.id === opened || undefined}>
                <summary>
                  {plan.photoId ? <img className="thumb" src={photoSrc(plan.photoId)} alt="" loading="lazy" /> : null}
                  <span>
                    <strong>{campaign.title}</strong>
                    <small>{whenLabel(plan, today)} · {campaign.status === 'draft' ? 'Draft' : 'Approved'}{plan.channels.length ? ` · ${plan.channels.map(channelLabel).join(', ')}` : ''}</small>
                  </span>
                </summary>
                {plan.photoId ? <p><a href={photoSrc(plan.photoId)} download="bakery-photo.jpg">Save the photo</a></p> : null}
                {posts.length ? posts.map(({ channel, subject, body }) => (
                  <div key={channel} className={styles.copy}>
                    <h3>{channelLabel(channel)}</h3>
                    {subject ? <p><strong>{subject}</strong></p> : null}
                    <p className="draft-copy">{body}</p>
                    <div className="buttons"><CopyButton label={`Copy the ${channelLabel(channel)} text`} text={[subject, body].filter(Boolean).join('\n\n')} /></div>
                  </div>
                )) : campaign.detail ? (
                  <div className={styles.copy}>
                    <p className="draft-copy">{campaign.detail}</p>
                    <div className="buttons"><CopyButton label="Copy the text" text={campaign.detail} /></div>
                  </div>
                ) : <p className="muted">Nothing written yet.</p>}
                <div className="buttons">
                  {canApprove && campaign.status === 'draft' ? <button type="button" disabled={pending} onClick={() => void approve(campaign)}>Approve draft</button> : null}
                  <button type="button" className="secondary" disabled={pending} onClick={() => show({ view: 'edit', campaign, fields: fieldsOf(campaign) })}>Edit</button>
                  {canApprove || mine ? <button type="button" className="secondary" disabled={pending} onClick={() => void remove(campaign)}>Delete</button> : null}
                </div>
              </details>
            </li>
          )
        })}
      </ul>
      {items.length ? <p className={styles.after}><a href={link('/workspace/calendar')}>See your calendar</a></p> : null}
    </div>
  )
}
