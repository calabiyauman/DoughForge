import { useState } from 'react'
import { usePhotoUpload } from '@/components/workspace/marketing/usePhotoUpload'
import styles from './assistant.module.css'
import type { ShownImage } from './session'

function blobOf(src: string): Blob {
  const [head, data] = src.split(',')
  const bytes = Uint8Array.from(atob(data), char => char.charCodeAt(0))
  return new Blob([bytes], { type: head.slice(5, head.indexOf(';')) })
}

function ChatImage({ image }: { image: ShownImage }) {
  const upload = usePhotoUpload()
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [error, setError] = useState('')
  async function save() {
    setState('saving')
    setError('')
    try {
      await upload(blobOf(image.src), image.caption)
      setState('saved')
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Couldn’t save this image.')
      setState('idle')
    }
  }
  const extension = image.src.startsWith('data:image/png') ? 'png' : image.src.startsWith('data:image/webp') ? 'webp' : 'jpg'
  function download() {
    const url = URL.createObjectURL(blobOf(image.src))
    const link = document.createElement('a')
    link.href = url
    link.download = `doughforge-image.${extension}`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }
  return (
    <figure className={styles.image}>
      <img src={image.src} alt={image.caption} />
      <figcaption>{image.caption}</figcaption>
      <div className={styles.imageActions}>
        <button type="button" onClick={download}>Download</button>
        {state === 'saved' ? <a href="/workspace/photos">Saved to Photos</a>
          : <button type="button" className="secondary" disabled={state === 'saving'} onClick={() => void save()}>{state === 'saving' ? 'Saving…' : 'Save to Photos'}</button>}
      </div>
      {error ? <p role="alert">{error}</p> : null}
    </figure>
  )
}

export function ChatImages({ images }: { images: ShownImage[] }) {
  if (!images.length) return null
  return (
    <details open className={styles.images}>
      <summary>Images from this chat ({images.length})</summary>
      <div className={styles.gallery}>
        {[...images].reverse().map(image => <ChatImage key={image.id} image={image} />)}
      </div>
    </details>
  )
}
