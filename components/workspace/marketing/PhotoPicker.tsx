'use client'

import { useState } from 'react'
import { useWorkspaceBackend } from '@/components/workspace/backend'
import type { CatalogPhoto } from '@/lib/workspace/types'
import { PHOTO_TYPES, usePhotoUpload } from './usePhotoUpload'
import styles from './marketing.module.css'

const PAGE = 11

export function PhotoPicker({ photos, value, onChange, onUpload }: {
  photos: CatalogPhoto[]
  value: string
  onChange: (photoId: string) => void
  onUpload: (photo: CatalogPhoto) => void
}) {
  const { photoSrc } = useWorkspaceBackend()
  const upload = usePhotoUpload()
  const [limit, setLimit] = useState(PAGE)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // The chosen photo stays in view even when it's an old one.
  const shown = photos.filter(({ id }, index) => index < limit || id === value)

  async function add(file: File | undefined) {
    if (!file) return
    setBusy(true)
    setError('')
    try {
      const photo = await upload(file)
      onUpload(photo)
      onChange(photo.id)
    } catch (problem) {
      setError((problem as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <fieldset className={styles.picker}>
      <legend>Photo</legend>
      <div className={styles.choices}>
        <label className={styles.choice}>
          <input type="radio" name="campaign-photo" checked={!value} onChange={() => onChange('')} /><span>No photo</span>
        </label>
        {shown.map(({ id, caption }, index) => (
          <label key={id} className={styles.choice}>
            <input type="radio" name="campaign-photo" checked={value === id} onChange={() => onChange(id)} />
            <img src={photoSrc(id)} alt={caption || `Photo ${index + 1}`} loading="lazy" />
          </label>
        ))}
      </div>
      {photos.length > shown.length ? <button type="button" className="secondary" onClick={() => setLimit(limit + 12)}>Show more photos</button> : null}
      <label className="file">Add a new photo<input type="file" accept={PHOTO_TYPES} disabled={busy} onChange={(event) => { void add(event.target.files?.[0]); event.target.value = '' }} /></label>
      <p role="status" className={busy ? 'muted' : styles.hidden}>{busy ? 'Adding your photo…' : ''}</p>
      {error ? <p role="alert" className="error">{error}</p> : null}
    </fieldset>
  )
}
