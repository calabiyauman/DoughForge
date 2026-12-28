'use client'

import { useRouter } from 'next/navigation'
import { useRef, useState } from 'react'
import { DoughForgeLogo } from '@/components/brand/DoughForgeLogo'
import { useWorkspaceBackend } from '@/components/workspace/backend'
import { PHOTO_TYPES, useLogoUpload } from '@/components/workspace/marketing/usePhotoUpload'
import { useSave } from '@/components/workspace/useSave'
import styles from './bakery-picture.module.css'

export function BakeryPicture({ name, logoId }: { name: string; logoId: string }) {
  const router = useRouter()
  const { photoSrc } = useWorkspaceBackend()
  const { save, error, setError } = useSave()
  const upload = useLogoUpload()
  const [current, setCurrent] = useState(logoId)
  const [busy, setBusy] = useState('')
  const [status, setStatus] = useState('')
  const picker = useRef<HTMLInputElement>(null)
  const message = useRef<HTMLParagraphElement>(null)

  function done(id: string, text: string) {
    setCurrent(id)
    setStatus(text)
    requestAnimationFrame(() => message.current?.focus())
  }

  async function add(file: File | undefined) {
    if (!file) return
    setError('')
    setStatus('')
    setBusy('Adding your picture…')
    try {
      done((await upload(file)).id, 'Picture saved.')
      // Shows it in the menu too.
      router.refresh()
    } catch (problem) {
      setError((problem as Error).message)
    }
    setBusy('')
  }

  async function remove() {
    if (!window.confirm('Remove your bakery picture? This can’t be undone.')) return
    setStatus('')
    setBusy('Removing your picture…')
    if (await save('DELETE', '/api/workspace/logo')) done('', 'Picture removed.')
    setBusy('')
  }

  return (
    <section className="card" aria-labelledby="bakery-picture">
      <h2 id="bakery-picture">Picture or logo</h2>
      <div className={styles.row}>
        <div className={styles.preview}>
          {current ? <img src={photoSrc(current)} alt={`${name} picture`} /> : <DoughForgeLogo />}
        </div>
        <div className={styles.about}>
          <p>{current ? 'This shows in your menu, and to customers on your shop and bakery site.' : 'Add one to show it in your menu, and to customers on your shop and bakery site. Until then, your menu shows the DoughForge mark.'}</p>
          <p className="muted">JPEG, PNG or WebP. A square picture works best. Photos are cropped to a square, and PNG logos are shown whole.</p>
          <div className="buttons">
            <button type="button" disabled={!!busy} onClick={() => picker.current?.click()}>{current ? 'Change picture' : 'Add a picture'}</button>
            <input ref={picker} type="file" accept={PHOTO_TYPES} hidden aria-label="Choose a picture or logo" onChange={(event) => { void add(event.target.files?.[0]); event.target.value = '' }} />
            {current ? <button type="button" className="secondary" disabled={!!busy} onClick={() => void remove()}>Remove</button> : null}
          </div>
          <p role="status" ref={message} tabIndex={-1} className={`${status ? 'ok' : 'muted'} ${styles.status}`}>{busy || status}</p>
          {error ? <p role="alert" className="error">{error}</p> : null}
        </div>
      </div>
    </section>
  )
}
