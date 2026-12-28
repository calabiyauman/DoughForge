'use client'

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useWorkspaceBackend } from '@/components/workspace/backend'
import {
  readRecentVideos, readVideoLibrary, readVideoSearch, type RecentVideos, type Video, type VideoLibrary, type VideoSearch,
} from '@/lib/trends/publicReadings'
import { libraryVideos, videoLink, type LibraryVideo } from '@/lib/trends/videoList'
import { videoWords } from '@/lib/trends/videoRelevance'
import { campaignLink } from '@/lib/workspace/campaignLinks'
import type { Idea } from '@/lib/workspace/types'
import type { StartIdea } from './BakeryPlanner'
import styles from './trends.module.css'

const MODES = { library: 'Tutorials', recent: 'New uploads', search: 'Search YouTube' } as const
type Mode = keyof typeof MODES
const FIRST_SEARCH: VideoSearch = { category: '', topic: '', country: 'US', days: '7', order: 'relevance' }
const external = { target: '_blank', rel: 'noopener noreferrer' }
const PAGE = 12
const daysLabel = (days: number) => days === 1 ? 'Last 24 hours' : `Last ${days} days`

function Card({ video, today, saved, onIdea }: { video: Video | LibraryVideo; today: string; saved: boolean; onIdea: StartIdea }) {
  const { link } = useWorkspaceBackend()
  const tutorial = 'trial' in video ? video : null
  const name = (tutorial?.idea ?? video.title).slice(0, 100)
  const idea = { name, topic: video.title.slice(0, 100), url: videoLink(video.id), date: today, notes: tutorial?.trial ?? 'From a YouTube video' }
  const counts = 'channel' in video ? ([['views', video.views], ['likes', video.likes], ['comments', video.comments]] as const).flatMap(([label, count]) => count == null ? [] : [`${Number(count).toLocaleString('en-US')} ${label}`]) : []
  return <li>
    <a {...external} href={videoLink(video.id)}>
      <img loading="lazy" referrerPolicy="no-referrer" alt="" src={`https://i.ytimg.com/vi/${video.id}/mqdefault.jpg`} />
      {video.title}{tutorial && tutorial.count > 1 ? `, video ${tutorial.index + 1} of ${tutorial.count}` : ''}
    </a>
    <small>{'channel' in video ? `${video.channel} · ${new Date(video.published).toLocaleDateString('en-US')}` : video.category}{counts.length ? ` · ${counts.join(' · ')}` : ''}</small>
    {tutorial ? <p><strong>{tutorial.idea}.</strong> {tutorial.trial}</p> : null}
    <div className={styles.cardLinks}>
      <button type="button" disabled={saved} aria-label={`${saved ? 'Saved' : 'Save'} ${name} as an idea`} onClick={() => onIdea(idea)}>{saved ? 'Saved' : 'Save idea'}</button>
      {tutorial && !saved ? <button type="button" aria-label={`Compare two batches of ${name}`} onClick={() => onIdea({ ...idea, test: { price: null, a: { change: '', cost: null, made: null }, b: { change: '', cost: null, made: null }, notes: '', pick: 'undecided' } })}>Compare two batches</button> : null}
      <a aria-label={`Write a recipe from your notes on ${name}`} href={link(`/workspace/kitchen/recipe-lab?${new URLSearchParams({ video: video.id, topic: video.title.slice(0, 100) })}`)}>Write a recipe from your notes</a>
      <a aria-label={`Plan a post about ${name}`} href={link(campaignLink({ title: name, topic: video.title.slice(0, 100) }))}>Plan a post</a>
    </div>
  </li>
}

export function BakeryVideos({ ideas, today, onIdea }: { ideas: Idea[]; today: string; onIdea: StartIdea }) {
  const [data, setData] = useState<VideoLibrary | null>()
  const [recent, setRecent] = useState<RecentVideos | null>()
  const [found, setFound] = useState<VideoLibrary>()
  const [mode, setMode] = useState<Mode>('library')
  const [busy, setBusy] = useState(false)
  const [search, setSearch] = useState(FIRST_SEARCH)
  const [word, setWord] = useState('')
  const [channel, setChannel] = useState('')
  const [days, setDays] = useState(90)
  const [order, setOrder] = useState<'mix' | 'az' | 'saved'>('mix')
  const [mix, setMix] = useState(0)
  const [limit, setLimit] = useState(PAGE)

  const load = useCallback(() => {
    setData(undefined)
    readVideoLibrary().then(setData).catch(() => setData(null))
  }, [])
  useEffect(load, [load])

  const loadRecent = () => {
    setRecent(undefined)
    readRecentVideos().then(setRecent).catch(() => setRecent(null))
  }

  function open(next: Mode) {
    setMode(next)
    setLimit(PAGE)
    setWord('')
    if (next === 'recent' && !recent) loadRecent()
  }

  async function onSearch(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    const result = await readVideoSearch(search).catch(() => null)
    setFound(result ?? { ...data!, status: 'unavailable', videos: [] })
    setLimit(PAGE)
    setBusy(false)
  }

  if (data === undefined) return <p role="status">Loading bakery videos…</p>
  if (data === null) return <section className="card"><p>Videos aren’t available right now.</p><button type="button" className="secondary" onClick={load}>Try again</button></section>

  const { options, library } = data
  const saved = new Set(ideas.map(({ url }) => url))
  const matches = (video: Video | LibraryVideo) => [video.title, 'channel' in video ? video.channel : [video.idea, video.trial, video.category].join(' ')].join(' ').toLowerCase().includes(word.trim().toLowerCase())
  const topics = options.topics.filter(({ category }) => !search.category || category === search.category)
  const listed = (): (Video | LibraryVideo)[] => {
    switch (mode) {
      case 'library': return libraryVideos(library, { category: search.category, topic: search.topic, order, mix }).filter((video) => matches(video) && (order !== 'saved' || saved.has(videoLink(video.id))))
      case 'recent': return (recent?.videos ?? []).filter((video) => matches(video) && (!channel || video.channel === channel) && Date.parse(video.published) >= Date.now() - days * 86_400_000)
      case 'search': return found?.status === 'ok' ? found.videos : []
      default: {
        const exhaustive: never = mode
        return exhaustive
      }
    }
  }
  const videos = listed()
  const choose = (label: string, value: string | number, change: (value: string) => void, choices: ReactNode) => <label>{label}<select value={value} onChange={(event) => { change(event.target.value); setLimit(PAGE) }}>{choices}</select></label>
  const wordFilter = <label>Find a video<input type="search" value={word} onChange={(event) => { setWord(event.target.value); setLimit(PAGE) }} /></label>
  const topicFilters = <>
    {choose('Category', search.category, (category) => setSearch({ ...search, category, topic: '' }), <><option value="">All</option>{[...new Set(options.topics.map(({ category }) => category))].map((name) => <option key={name}>{name}</option>)}</>)}
    {choose('Product', search.topic, (topic) => setSearch({ ...search, topic }), <><option value="">All</option>{topics.map(({ name }) => <option key={name}>{name}</option>)}</>)}
  </>
  const problem = mode === 'search' && found && found.status !== 'ok'
    ? found.status === 'limited' ? 'That’s all the searches for now. Try again in an hour.' : found.status === 'unconfigured' ? 'Searching from here isn’t available yet. Use the YouTube link below.' : 'Search isn’t available right now. Try again soon.'
    : ''
  const leftOut = mode === 'search' && found?.leftOut ? ` We left out ${found.leftOut} that didn’t look like baking.` : ''
  const none = mode === 'search' ? `No baking videos found.${leftOut} Try a longer time or another product.` : 'No videos match.'

  return <section className="card">
    <div className="actions" role="group" aria-label="Kinds of videos">
      {(Object.keys(MODES) as Mode[]).map((key) => <button key={key} type="button" aria-pressed={mode === key} onClick={() => open(key)}>{MODES[key]}</button>)}
    </div>
    <p>{mode === 'library' ? 'Baking tutorials we picked, each with something to try. They aren’t ranked.' : mode === 'recent' ? 'The newest videos from well-known baking channels.' : 'Search YouTube for baking videos. Views are worldwide. The country is where a video can be watched, not where it’s popular.'}</p>
    {mode === 'search' ? <form className={styles.search} onSubmit={onSearch}>
      <div className={styles.filters}>
        {topicFilters}
        {choose('Can be watched in', search.country, (country) => setSearch({ ...search, country }), Object.entries(options.countries).map(([code, name]) => <option key={code} value={code}>{name}</option>))}
        {choose('Published', search.days, (value) => setSearch({ ...search, days: value }), options.days.map((value) => <option key={value} value={value}>{daysLabel(value)}</option>))}
        {choose('Sort by', search.order, (value) => setSearch({ ...search, order: value }), Object.entries(options.orders).map(([key, name]) => <option key={key} value={key}>{name}</option>))}
      </div>
      <button type="submit" disabled={busy}>{busy ? 'Searching…' : 'Search videos'}</button>
    </form> : <div className={styles.filters}>
      {wordFilter}
      {mode === 'library' ? <>
        {topicFilters}
        {choose('Order', order, (value) => setOrder(value as typeof order), <><option value="mix">A mix</option><option value="az">A to Z</option><option value="saved">Saved</option></>)}
      </> : <>
        {choose('Channel', channel, setChannel, <><option value="">All</option>{[...new Set((recent?.videos ?? []).map((video) => video.channel))].map((name) => <option key={name}>{name}</option>)}</>)}
        {choose('Published', days, (value) => setDays(Number(value)), options.days.map((value) => <option key={value} value={value}>{daysLabel(value)}</option>))}
      </>}
    </div>}
    <div className="actions">
      <p role="status">{problem || (mode === 'recent' && recent === undefined ? 'Checking baking channels…' : mode === 'recent' && !recent ? 'New uploads aren’t available right now.' : mode === 'search' && !found ? '' : videos.length ? `${videos.length} ${videos.length === 1 ? 'video' : 'videos'}${leftOut && `.${leftOut}`}` : none)}</p>
      {mode === 'recent' && recent === null ? <button type="button" className="secondary" onClick={loadRecent}>Try again</button> : null}
      {mode === 'library' && order === 'mix' ? <button type="button" className="secondary" onClick={() => { setMix(mix + 11); setLimit(PAGE) }}>Show a different mix</button> : null}
    </div>
    <ul className={styles.videos}>{videos.slice(0, limit).map((video) => <Card key={video.id} video={video} today={today} saved={saved.has(videoLink(video.id))} onIdea={onIdea} />)}</ul>
    {videos.length > limit ? <button type="button" className="secondary" onClick={() => setLimit(limit + PAGE)}>Show more videos</button> : null}
    <p className={styles.links}>
      <a {...external} href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${videoWords(search)} recipe`)}`}>Open YouTube</a>
      <a {...external} href="https://ads.tiktok.com/business/creativecenter/">TikTok Creative Center</a>
    </p>
  </section>
}
