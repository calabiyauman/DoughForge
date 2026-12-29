'use client'

import { useEffect, useRef, useState } from 'react'
import { useWorkspaceBackend } from '@/components/workspace/backend'
import { announceSettingsSaved, registerSettingsPart, saveOtherSettings } from '@/components/workspace/settingsSave'
import type { bakerySpecialties } from '@/lib/bakery-specialties/service'
import { mountEditor } from '@/public/bakery-specialties/editor.js'
import { recommend, unrestricted } from '@/public/bakery-specialties/preferences.js'
import '@/public/bakery-specialties/specialties.css'

type Settings = Awaited<ReturnType<typeof bakerySpecialties>>
const url = '/api/workspace/settings/specialties'

function useSettings() {
  const { request } = useWorkspaceBackend()
  const [settings, setSettings] = useState<Settings>()
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    request(url, { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const data = await response.json()
        if (controller.signal.aborted) return
        if (!response.ok) setError(data.error || 'Unable to load specialties.')
        else setSettings(data)
      })
      .catch(() => { if (!controller.signal.aborted) setError('Unable to load specialties. Check your connection.') })
    return () => controller.abort()
  }, [request])
  return { settings, error }
}

export default function BakerySpecialties({ bakeryId }: { bakeryId: string }) {
  const { request } = useWorkspaceBackend()
  const { settings: saved, error } = useSettings()
  const settings = saved?.bakeryId === bakeryId ? saved : undefined
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!settings?.editable || !host.current) return
    let revision = settings.revision
    const editor = mountEditor(host.current, settings.preferences, async preferences => {
      const response = await request(url, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bakeryId, revision, preferences }),
      })
      const data = await response.json()
      if (!response.ok) throw Error(data.error || 'Could not save specialties.')
      revision = data.revision
      announceSettingsSaved()
    }, { beforeSave: () => saveOtherSettings('specialties') })
    if (window.location.hash === '#trend-topics') host.current.querySelector('#trend-topics')?.scrollIntoView()
    if (window.location.hash === '#bakery-specialties') host.current.scrollIntoView()
    const forget = registerSettingsPart('specialties', editor)
    const warn = (event: BeforeUnloadEvent) => { if (editor.dirty()) event.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => {
      forget()
      window.removeEventListener('beforeunload', warn)
    }
  }, [settings, bakeryId, request])
  return <section id="bakery-specialties">
    {error || (saved && !settings) ? <p role="alert">{error || 'Workspace changed.'} Reload to try again.</p> :
      !settings ? <p role="status">Loading specialties…</p> :
        settings.editable ? <div ref={host} /> :
          <p>Ask an owner or manager to update bakery specialties.</p>}
  </section>
}

export function useSpecialtyTopics<T extends { name: string }>(topics?: T[]) {
  const { settings, error } = useSettings()
  const [all, showAll] = useState(false)
  const result = recommend(topics ?? [], settings?.preferences ?? unrestricted(), all)
  const pending = !settings && !error
  const controls = !topics ? null : pending ? <p role="status">Checking your topics…</p> :
    error ? <p role="status">Your topics are unavailable. Showing all topics.</p> :
      <div className="bk-summary">
        {result.summary && <>
          <div><strong>{result.summary}</strong><small>{result.note}</small></div>
          <button type="button" className="secondary" onClick={() => showAll(!all)}>
            {all ? 'Use my topics' : 'Show all'}
          </button>
        </>}
        {settings?.editable && <a href="/workspace/settings#trend-topics">{result.summary ? 'Edit topics' : 'Choose topics to follow'}</a>}
      </div>
  return { controls, rows: pending ? [] : result.rows }
}
