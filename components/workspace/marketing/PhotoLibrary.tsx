'use client'

import { useRef, useState, type FormEvent } from 'react'
import { useWorkspaceBackend } from '@/components/workspace/backend'
import { useSave } from '@/components/workspace/useSave'
import { campaignLink } from '@/lib/workspace/campaignLinks'
import { employeeCanChangePhoto, MAX_PHOTOS, photoUses } from '@/lib/workspace/marketing'
import type { Campaign, CatalogItem, CatalogPhoto } from '@/lib/workspace/types'
import styles from './marketing.module.css'
import { PHOTO_TYPES, usePhotoUpload } from './usePhotoUpload'

const PAGE = 24

export function PhotoLibrary({ photos, campaigns, catalog, userId, canChangeAll }: {
  photos: CatalogPhoto[]
  campaigns: Campaign[]
  catalog: CatalogItem[]
  userId: string
  // Owners and managers. Employees can only change photos they added.
  canChangeAll: boolean
}) {
  const { link, photoSrc } = useWorkspaceBackend()
  const { save, pending, error, setError } = useSave()
  const upload = usePhotoUpload()
  const [items, setItems] = useState(photos)
  const [limit, setLimit] = useState(PAGE)
  const [editing, setEditing] = useState('')
  const [caption, setCaption] = useState('')
  const [adding, setAdding] = useState('')
  const [status, setStatus] = useState('')
  const picker = useRef<HTMLInputElement>(null)
  const message = useRef<HTMLParagraphElement>(null)

  async function add(files: File[]) {
    setError('')
    setStatus('')
    let added = 0
    try {
      for (const file of files) {
        setAdding(files.length > 1 ? `Adding photo ${added + 1} of ${files.length}…` : 'Adding your photo…')
        const photo = await upload(file)
        added++
        setItems((current) => [photo, ...current])
      }
    } catch (problem) {
      setError((problem as Error).message)
    }
    setAdding('')
    if (added) setStatus(added === 1 ? 'Photo added.' : `${added} photos added.`)
  }

  function done(text: string) {
    setEditing('')
    setStatus(text)
    requestAnimationFrame(() => message.current?.focus())
  }

  async function describe(event: FormEvent, id: string) {
    event.preventDefault()
    const result = await save<{ photo: CatalogPhoto }>('PATCH', `/api/workspace/photos/${id}`, { caption })
    if (!result) return
    setItems((current) => current.map((photo) => photo.id === id ? result.photo : photo))
    done('Description saved.')
  }

  async function remove(photo: CatalogPhoto) {
    if (!window.confirm('Delete this photo? This can’t be undone.')) return
    if (!await save('DELETE', `/api/workspace/photos/${photo.id}`)) return
    setItems((current) => current.filter(({ id }) => id !== photo.id))
    done('Photo deleted.')
  }

  return (
    <div>
      <div className="toolbar">
        <p role="status" ref={message} tabIndex={-1} className={`${status ? 'ok' : 'muted'} form-title`}>{adding || status || (items.length ? `${items.length} of ${MAX_PHOTOS} photos` : '')}</p>
        <button type="button" disabled={!!adding} onClick={() => picker.current?.click()}>{adding ? 'Adding…' : 'Add photos'}</button>
        <input ref={picker} type="file" accept={PHOTO_TYPES} multiple hidden aria-label="Choose photos" onChange={(event) => { void add([...(event.target.files ?? [])]); event.target.value = '' }} />
      </div>
      {canChangeAll ? null : <p className="muted">You can use any photo in a post. You can rename or delete the ones you added until a product, an approved campaign or someone else’s post uses them.</p>}
      {error ? <p role="alert" className="error">{error}</p> : null}
      {items.length === 0 ? (
        <div className="empty-state">
          <h2>No photos yet</h2>
          <p>Add pictures of what you bake, and use them in posts{canChangeAll ? ' and on your products' : ''}.</p>
        </div>
      ) : null}
      <ul className={`plain ${styles.photos}`}>
        {items.slice(0, limit).map((photo, index) => {
          const name = photo.caption || `photo ${index + 1}`
          const used = photoUses(photo.id, { catalog, campaigns })
          const canChange = canChangeAll || employeeCanChangePhoto(photo, userId, { catalog, campaigns })
          return (
            <li key={photo.id}>
              <img src={photoSrc(photo.id)} alt={photo.caption || 'Bakery photo'} loading="lazy" />
              {editing === photo.id ? (
                <form onSubmit={(event) => void describe(event, photo.id)}>
                  <label>What’s in this photo?<input autoFocus value={caption} maxLength={120} onChange={(event) => setCaption(event.target.value)} /></label>
                  <div className="buttons">
                    <button type="submit" disabled={pending}>Save</button>
                    <button type="button" className="secondary" disabled={pending} onClick={() => done('')}>Cancel</button>
                  </div>
                </form>
              ) : (
                <>
                  {photo.caption ? <strong>{photo.caption}</strong> : null}
                  {used.length ? <small>Used in {used.slice(0, 2).join(' and ')}{used.length > 2 ? ` and ${used.length - 2} more` : ''}</small> : null}
                  <div className={styles.photoActions}>
                    <a href={link(campaignLink({ photo: photo.id }))} aria-label={`Plan a post with ${name}`}>Plan a post</a>
                    {canChange ? <button type="button" className={styles.text} aria-label={`Describe ${name}`} onClick={() => { setStatus(''); setError(''); setCaption(photo.caption ?? ''); setEditing(photo.id) }}>{photo.caption ? 'Rename' : 'Describe'}</button> : null}
                    {canChange && !used.length ? <button type="button" className={styles.text} disabled={pending} aria-label={`Delete ${name}`} onClick={() => void remove(photo)}>Delete</button> : null}
                  </div>
                </>
              )}
            </li>
          )
        })}
      </ul>
      {items.length > limit ? <button type="button" className="secondary" onClick={() => setLimit(limit + PAGE)}>Show more photos</button> : null}
    </div>
  )
}
