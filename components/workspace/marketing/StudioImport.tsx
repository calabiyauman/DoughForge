'use client'

import { useEffect, useState } from 'react'
import { useSave } from '@/components/workspace/useSave'
import { newStudioWork, STUDIO_DATABASE, studioWork, type StudioWork } from '@/lib/workspace/studioImport'
import type { Campaign, Idea } from '@/lib/workspace/types'
import { useLogoUpload, usePhotoUpload } from './usePhotoUpload'

type Progress = { photos: Record<string, string>; done?: boolean }

// Reads what the old Studio saved in this browser. It never creates, changes or deletes it.
async function readStudio(): Promise<unknown> {
  const names = await indexedDB.databases()
  if (!names.some(({ name }) => name === STUDIO_DATABASE)) return null
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(STUDIO_DATABASE)
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const database = open.result
      if (!database.objectStoreNames.contains('store')) {
        database.close()
        return resolve(null)
      }
      const saved = database.transaction('store', 'readonly').objectStore('store').get('data')
      saved.onsuccess = () => { database.close(); resolve(saved.result) }
      saved.onerror = () => { database.close(); reject(saved.error) }
    }
  })
}

const count = (total: number, one: string, many: string) => total ? [`${total} ${total === 1 ? one : many}`] : []

export function StudioImport({ bakeryId, hasLogo, campaigns, ideas }: { bakeryId: string; hasLogo: boolean; campaigns: Campaign[]; ideas: Idea[] }) {
  const { save, error, setError } = useSave()
  const upload = usePhotoUpload()
  const uploadLogo = useLogoUpload()
  const [work, setWork] = useState<StudioWork>()
  const [step, setStep] = useState('')
  const [hidden, setHidden] = useState(false)
  const note = `doughforge.studio-import.${bakeryId}`

  // Remembered in this browser, next to the old data it's about.
  function progress(): Progress {
    try {
      return { photos: {}, ...JSON.parse(localStorage.getItem(note) ?? '{}') }
    } catch {
      return { photos: {} }
    }
  }
  function remember(changes: Partial<Progress>) {
    try {
      localStorage.setItem(note, JSON.stringify({ ...progress(), ...changes }))
    } catch {
      // Without it, the card is offered again and still skips what was saved.
    }
  }

  useEffect(() => {
    if (progress().done) return
    // Browsers that can't list their databases, or block them, have nothing to offer.
    readStudio().then((saved) => { if (saved) setWork(studioWork(saved)) }).catch(() => undefined)
    // Once, when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!work || hidden) return null
  const found = newStudioWork(work, { campaigns, ideas, photos: progress().photos, hasLogo })
  const parts = [...count(found.campaigns.length, 'campaign', 'campaigns'), ...count(found.photos.length, 'photo', 'photos'), ...count(found.ideas.length, 'idea', 'ideas'), ...(found.picture ? ['a profile picture'] : [])]
  if (!parts.length) return null

  async function bringIn() {
    setError('')
    try {
      for (const [place, { index, data }] of found.photos.entries()) {
        setStep(`Adding photo ${place + 1} of ${found.photos.length}…`)
        const photo = await upload(await (await fetch(data)).blob())
        remember({ photos: { ...progress().photos, [index]: photo.id } })
      }
      if (found.picture) {
        setStep('Adding your bakery picture…')
        await uploadLogo(await (await fetch(found.picture)).blob())
      }
    } catch (problem) {
      setStep('')
      return setError((problem as Error).message)
    }
    setStep('Adding your campaigns and ideas…')
    const photos = progress().photos
    for (const { input, photo } of found.campaigns) {
      if (!await save('POST', '/api/workspace/campaigns', { ...input, photoId: photo === null ? '' : photos[photo] ?? '' })) return setStep('')
    }
    for (const idea of found.ideas) {
      if (!await save('POST', '/api/workspace/ideas', idea)) return setStep('')
    }
    remember({ done: true })
    // Loads the lists again with everything that came in.
    window.location.reload()
  }

  return (
    <section className="card" aria-label="Bring in your Studio work">
      <h2>Bring in what you made in the Studio</h2>
      <p>You have {parts.join(', ').replace(/, ([^,]*)$/, ' and $1')} saved in this browser. Campaigns come in as drafts for you to check.{found.picture ? ' The profile picture becomes your bakery picture, which customers see on your shop and site. You can change it in Settings.' : ''}</p>
      {error ? <p role="alert" className="error">{error}</p> : null}
      <p role="status">{step}</p>
      <div className="buttons">
        <button type="button" disabled={!!step} onClick={() => void bringIn()}>{step ? 'Bringing it in…' : 'Bring it in'}</button>
        <button type="button" className="secondary" disabled={!!step} onClick={() => { remember({ done: true }); setHidden(true) }}>No thanks</button>
      </div>
    </section>
  )
}
