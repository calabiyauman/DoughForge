'use client'

import { useEffect, useRef } from 'react'
import type { BusinessSettings } from '@/lib/business-settings/store'
import type { ConnectionView } from '@/lib/connections/service'
import { mountEditor } from '@/public/business-settings/editor.js'
import { addressSuggestions } from '@/public/google-places/address.js'
import { comingSources, type Choice, type ImportSource } from '@/public/business-settings/panel.js'
import { announceSettingsSaved, registerSettingsPart, saveOtherSettings } from './settingsSave'

export type SquareStatus = Pick<ConnectionView, 'state' | 'canManage' | 'environment'>

async function send<T>(path: string, method: 'POST' | 'PUT', body: unknown, fallback: string): Promise<T> {
  const response = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
  const result = await response?.json().catch(() => null)
  if (!response?.ok || !result) throw new Error(result?.error || fallback)
  return result as T
}

function squareSource({ state, canManage, environment }: SquareStatus, run: NonNullable<ImportSource['run']>): ImportSource {
  const title = 'Square'
  const connections = { href: '/workspace/connections' }
  switch (state) {
    case 'connected': return {
      title, ...(environment === 'sandbox' && { badge: 'Test account' }), button: 'Import from Square', busy: 'Reading your Square details…', run,
      text: 'Brings in your name, contact details, address, hours and links from your connected account.',
    }
    case 'not-connected':
    case 'confirm':
    case 'needs-reconnecting':
    case 'disconnecting': return {
      title, ...connections, button: canManage ? (state === 'needs-reconnecting' ? 'Reconnect Square' : 'Connect Square') : 'See connections',
      text: canManage ? 'Connect your account once, then import your details with one click.' : 'The bakery owner needs to connect Square first. Then you can import with one click.',
    }
    case 'unavailable': return { title, badge: 'Not available yet', text: 'Square isn’t set up in DoughForge yet.' }
    case 'paused': return { title, badge: 'Paused', text: 'DoughForge has paused Square for now.' }
    default: {
      const exhaustive: never = state
      return exhaustive
    }
  }
}

export function BusinessSettingsForm({ initial, square, places = false }: { initial: BusinessSettings & { bakeryId: string }; square: SquareStatus; places?: boolean }) {
  const host = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!host.current) return
    const { bakeryId } = initial
    let revision = initial.revision
    const find = (body: Record<string, unknown>) =>
      send<{ choices: Choice[] }>('/api/workspace/settings/import', 'POST', { bakeryId, ...body }, 'We couldn’t import your details. Check your connection and try again.')
    const sources: ImportSource[] = [
      {
        title: 'Your bakery website', address: initial.profile.values.website ?? '', button: 'Import from website', busy: 'Reading your website. This can take up to half a minute…',
        text: 'We read your home page and a few pages such as Contact and About.',
        confirms: 'By importing, you confirm this is your own bakery’s website.',
        run: address => find({ source: 'website', address, ownSite: true }),
      },
      squareSource(square, () => find({ source: 'square' })),
      ...comingSources.map(source => places && source.title === 'Google Business Profile' ? {
        ...source, href: '#google-listing', button: 'See your Google Maps listing',
        text: 'Importing from Google Business Profile needs Google’s approval. You can link your Google Maps listing above, or copy your details into “Other ways to import”.',
      } : source),
    ]
    const editor = mountEditor(host.current, initial.profile, async profile => {
      const saved = await send<BusinessSettings>('/api/workspace/settings', 'PUT', { bakeryId, revision, profile }, 'Could not save. Check your connection and try again.')
      if (!Number.isSafeInteger(saved.revision) || Object.entries(profile.values).some(([key, value]) => saved.profile?.values?.[key] !== value)) {
        throw new Error('Could not save. Check your connection and try again.')
      }
      revision = saved.revision
      announceSettingsSaved()
    }, {
      sources, beforeSave: () => saveOtherSettings('details'),
      ...(places && { suggestAddress: (input: HTMLInputElement, label: HTMLElement) => { addressSuggestions(input, label, () => undefined) } }),
    })
    const forget = registerSettingsPart('details', editor)
    const warn = (event: BeforeUnloadEvent) => { if (editor.dirty()) event.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => {
      forget()
      window.removeEventListener('beforeunload', warn)
    }
  }, [initial, square, places])

  return <div ref={host}><p>Loading business settings…</p></div>
}
