'use client'

import { useEffect, useRef } from 'react'
import type { BusinessSettings } from '@/lib/business-settings/store'
import type { MetaId } from '@/lib/connections/meta'
import type { Reconnect } from '@/lib/connections/reconnect'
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

export type MetaStatus = SquareStatus & { provider: MetaId; saved?: boolean; reconnect?: Reconnect }

const META_COPY: Record<MetaId, { title: string; text: string }> = {
  facebook: { title: 'Facebook', text: 'Brings in your name, description, contact details, address, hours and links from your Facebook Page.' },
  instagram: { title: 'Instagram', text: 'Brings in your name, bio, website and Instagram link from your profile.' },
}

function connectionSource(
  { state, canManage, environment }: SquareStatus, run: NonNullable<ImportSource['run']>,
  title = 'Square', text = 'Brings in your name, contact details, address, hours and links from your connected account.', href = '/workspace/connections',
): ImportSource {
  switch (state) {
    case 'connected': return {
      title, ...(environment === 'sandbox' && { badge: 'Test account' }), button: `Import from ${title}`, busy: `Reading your ${title} details…`, run, text,
    }
    case 'not-connected':
    case 'confirm':
    case 'needs-reconnecting':
    case 'disconnecting': return {
      title, href, button: canManage ? `${state === 'needs-reconnecting' ? 'Reconnect' : 'Connect'} ${title}` : 'See connections',
      text: canManage ? 'Connect your account once, then import your details with one click.' : `The bakery owner needs to connect ${title} first. Then you can import with one click.`,
    }
    case 'unavailable': return { title, badge: 'Not available yet', text: `${title} isn’t set up in DoughForge yet.` }
    case 'paused': return { title, badge: 'Paused', text: `DoughForge has paused ${title} for now.` }
    default: {
      const exhaustive: never = state
      return exhaustive
    }
  }
}

const NO_META: MetaStatus[] = []

export function BusinessSettingsForm({ initial, square, places = false, meta = NO_META }: {
  initial: BusinessSettings & { bakeryId: string }; square: SquareStatus; places?: boolean; meta?: MetaStatus[]
}) {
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
      connectionSource(square, () => find({ source: 'square' })),
      ...meta.map(status => {
        const { title, text } = META_COPY[status.provider]
        const run = () => find({ source: status.provider })
        if (status.state === 'needs-reconnecting' && status.saved) return {
          title, badge: 'Reconnect needed', button: `Use saved ${title} details`, busy: `Loading your saved ${title} details…`, run,
          text: `Your ${title} connection has expired. You can still use the details we saved, or reconnect in Settings → Connected Accounts.`,
        }
        const source = connectionSource(status, run, title, text, `/workspace/connections#${status.provider}`)
        return status.reconnect?.state === 'soon' ? { ...source, badge: 'Reconnect soon' } : source
      }),
      ...comingSources.flatMap(source => {
        if (places && source.title === 'Google Business Profile') return [{
          ...source, href: '#google-listing', button: 'See your Google Maps listing',
          text: 'Importing from Google Business Profile needs Google’s approval. You can link your Google Maps listing above, or copy your details into “Other ways to import”.',
        }]
        if (meta.length && source.title === 'Facebook and Instagram') {
          return (Object.keys(META_COPY) as MetaId[]).filter(provider => !meta.some(status => status.provider === provider)).map(provider => ({
            ...source, title: META_COPY[provider].title, text: 'Meta has to approve DoughForge first. For now, copy your details into “Other ways to import”.',
          }))
        }
        return [source]
      }),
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
  }, [initial, square, places, meta])

  return <div ref={host}><p>Loading business settings…</p></div>
}
