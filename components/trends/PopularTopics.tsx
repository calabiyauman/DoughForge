'use client'

import { useCallback, useEffect, useState } from 'react'
import { useSpecialtyTopics } from '@/components/bakery-specialties/BakerySpecialties'
import { useWorkspaceBackend } from '@/components/workspace/backend'
import { pastDays, rankTopics, SORTS, topicEvidence, topicSummary, type RankedTopic, type TopicSort } from '@/lib/trends/popular'
import { readBakingPosts, readTrends, type BakingPosts, type TrendsFeed } from '@/lib/trends/publicReadings'
import { campaignLink } from '@/lib/workspace/campaignLinks'
import type { StartIdea } from './BakeryPlanner'
import styles from './trends.module.css'

const external = { target: '_blank', rel: 'noopener noreferrer' }
const number = (value: number | null | undefined) => value == null ? '—' : value.toLocaleString('en-US')
const percent = (value: number | null) => value === null ? '' : ` (${value > 0 ? '+' : ''}${value}%)`
const checked = (time: string) => new Date(time).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
const SOURCES = { wikipedia: ['Wikipedia', 'views'], mastodon: ['Mastodon', 'posts'], hn: ['Hacker News', 'threads'] } as const
type Topic = RankedTopic<TrendsFeed['rows'][number]>

function Chart({ views }: { views: number[] }) {
  const [low, high] = [Math.min(...views), Math.max(...views)]
  const points = views.map((value, index) => `${Math.round(index * 240 / (views.length - 1))},${high === low ? 50 : 88 - 76 * (value - low) / (high - low)}`).join(' ')
  return <svg className={styles.chart} viewBox="0 0 240 100" preserveAspectRatio="none" aria-hidden="true"><polyline points={points} /></svg>
}

function Conversation({ row }: { row: Topic }) {
  const { bluesky } = row.customer
  if (bluesky.status !== 'ok') return <p>Public posts on Bluesky aren’t available right now.</p>
  return <>
    <p>{number(bluesky.posts)} Bluesky posts from {number(bluesky.authors)} accounts mention this{bluesky.capped ? ' in the newest sample we read' : ' this week'}, with {number(bluesky.likeSum)} likes.{bluesky.stale ? ` Last read ${bluesky.end}.` : ''}</p>
    <ul>{bluesky.examples.filter(({ url }) => url.startsWith('https://bsky.app/profile/')).slice(0, 3).map(({ url, excerpt, date }) => (
      <li key={url}><a {...external} rel="noopener noreferrer nofollow" href={url}>{excerpt || 'View post'}</a> <small>{date}</small></li>
    ))}</ul>
  </>
}

function TopicDetails({ row, span, viewsEnd, today, onIdea }: { row: Topic; span: 7 | 14; viewsEnd: string; today: string; onIdea: StartIdea }) {
  const { link } = useWorkspaceBackend()
  const signal = row.momentum[span]
  const query = encodeURIComponent(row.name)
  return <>
    <p>{row.pattern.label}. {row.pattern.reason}</p>
    <div className="actions">
      <a className="btn" href={link(campaignLink({ topic: row.name, title: row.name }))}>Plan a post</a>
      <button type="button" className="secondary" onClick={() => onIdea({ name: row.name, topic: row.name, date: today, notes: topicEvidence(row, span) })}>Save idea</button>
    </div>
    <div className={styles.sources}>
      {signal.sources.map((source) => <div key={source.provider}>
        <b>{SOURCES[source.provider][0]}</b>
        <span>{source.now === null ? 'Unavailable' : `${number(source.now)} ${SOURCES[source.provider][1]}, compared with ${number(source.last)}`}</span>
        <small>{source.days} days to {source.end}{source.reason ? `. Not counted: ${source.reason.toLowerCase()}` : ''}</small>
      </div>)}
    </div>
    {row.views ? <>
      <Chart views={row.views} />
      <details>
        <summary>Wikipedia views for each day</summary>
        <ul className={styles.values}>{pastDays(viewsEnd, row.views.length).map((day, index) => <li key={day}><span>{day}</span> {number(row.views?.[index])}</li>)}</ul>
      </details>
    </> : null}
    <Conversation row={row} />
    <p>Look it up yourself:</p>
    <p className={styles.links}>
      <a {...external} href={`https://trends.google.com/trends/explore?geo=US&q=${query}`}>Google Trends</a>
      <a {...external} href={`https://www.pinterest.com/search/pins/?q=${query}`}>Pinterest</a>
      <a {...external} href={`https://www.tiktok.com/search?q=${query}`}>TikTok</a>
      <a {...external} href={`https://www.youtube.com/results?search_query=${query}`}>YouTube</a>
      <a {...external} href={`https://en.wikipedia.org/wiki/${encodeURIComponent(row.article)}`}>Wikipedia</a>
      <a {...external} href={`https://mastodon.social/tags/${encodeURIComponent(row.tag)}`}>Mastodon</a>
    </p>
  </>
}

function BakingTags({ posts, today, onIdea }: { posts: BakingPosts; today: string; onIdea: StartIdea }) {
  const most = posts.tags[0]?.[1] ?? 1
  return <section className="card">
    <h2>Baking posts on Mastodon</h2>
    <p>Tags used in {number(posts.total)} public baking posts from the last seven days.</p>
    {posts.tags.length ? null : <p>No related tags in this sample.</p>}
    <ul className={styles.tags}>
      {posts.tags.map(([tag, count]) => <li key={tag}>
        <a {...external} href={`https://mastodon.social/tags/${encodeURIComponent(tag)}`}>#{tag}</a>
        <span aria-hidden="true"><i style={{ width: `${100 * count / most}%` }} /></span>
        <b>{count}</b>
        <button type="button" className="secondary" aria-label={`Save ${tag} as an idea`} onClick={() => onIdea({
          name: tag, date: today, url: `https://mastodon.social/tags/${encodeURIComponent(tag)}`,
          notes: `#${tag} was in ${count} of ${posts.total} baking posts on Mastodon. Checked ${checked(posts.asOf)}.`,
        })}>Save idea</button>
      </li>)}
    </ul>
  </section>
}

export function PopularTopics({ today, find, onIdea }: { today: string; find: string; onIdea: StartIdea }) {
  const [feed, setFeed] = useState<TrendsFeed>()
  const [posts, setPosts] = useState<BakingPosts | null>()
  const [failed, setFailed] = useState(false)
  const [loading, setLoading] = useState(false)
  const [term, setTerm] = useState(find)
  const [category, setCategory] = useState('')
  const [span, setSpan] = useState<7 | 14>(7)
  const [sort, setSort] = useState<TopicSort>('signal')

  const load = useCallback(async () => {
    setLoading(true)
    const [trends, tags] = await Promise.allSettled([readTrends(), readBakingPosts()])
    // A failed refresh keeps the readings already on the page.
    if (trends.status === 'fulfilled' && trends.value.rows?.length) setFeed(trends.value)
    setFailed(trends.status === 'rejected' || !trends.value.rows?.length)
    setPosts(tags.status === 'fulfilled' && tags.value.loaded ? tags.value : null)
    setLoading(false)
  }, [])
  useEffect(() => { void load() }, [load])

  const ranked = feed && rankTopics(feed.rows, { term, category, span, sort })
  const specialties = useSpecialtyTopics(ranked)
  const summary = topicSummary(specialties.rows, span)
  const reading = feed?.demand.popularReading

  return <>
    <div className="actions">
      <p role="status">{loading ? 'Checking what’s popular…' : failed ? feed ? 'Couldn’t refresh. These are the last readings.' : 'Readings aren’t available right now.' : feed ? `Checked ${checked(feed.asOf)}` : ''}</p>
      <button type="button" className="secondary" disabled={loading} onClick={() => void load()}>Refresh</button>
    </div>
    {feed ? <>
      <section className="card">
        <h2>{summary.title}</h2>
        <p>{summary.advice}</p>
        <small>From Wikipedia views and Mastodon and Hacker News posts worldwide, not sales near you. Facebook, Instagram and TikTok aren’t included.</small>
      </section>
      <section className="card">
        <div className={styles.filters}>
          <label>Find a product<input type="search" value={term} onChange={(event) => setTerm(event.target.value)} /></label>
          <label>Category<select value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="">All</option>
            {[...new Set(feed.rows.map((row) => row.category))].map((name) => <option key={name}>{name}</option>)}
          </select></label>
          <label>Compare<select value={span} onChange={(event) => setSpan(event.target.value === '14' ? 14 : 7)}><option value="7">Last 7 days</option><option value="14">Last 14 days</option></select></label>
          <label>Sort by<select value={sort} onChange={(event) => setSort(event.target.value as TopicSort)}>
            {Object.entries(SORTS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
        </div>
        {specialties.controls}
        {ranked?.length ? null : <p>No matches. <button type="button" className="secondary" onClick={() => { setTerm(''); setCategory('') }}>Clear filters</button></p>}
        {specialties.rows.map((row) => <details key={row.article} open={specialties.rows.length === 1 || undefined}>
          <summary>
            <b>{row.name}</b> · {row.momentum[span].direction}
            <small>{number(row.now)} Wikipedia views in {span} days{percent(row.change)} · {number(row.posts)} on Mastodon in 3 days</small>
          </summary>
          <TopicDetails row={row} span={span} viewsEnd={feed.viewsEnd} today={today} onIdea={onIdea} />
        </details>)}
      </section>
    </> : loading || !failed ? null : <section className="card"><p>Try again in a few minutes.</p></section>}
    {posts ? <BakingTags posts={posts} today={today} onIdea={onIdea} /> : null}
    {reading?.status === 'ok' ? <section className="card">
      <h2>What people are reading on Wikipedia</h2>
      {reading.matches.length ? <ul>{reading.matches.map(({ title, views, rank, list }) => <li key={title + list}><b>{title}</b> · {number(views)} Wikipedia views{rank ? `, number ${rank} that day` : ''}</li>)}</ul>
        : <p>No baking or holiday pages were among the {number(reading.sampleSize)} most-read Wikipedia articles.</p>}
    </section> : null}
    {feed ? <details className="card">
      <summary><b>Where these numbers come from</b></summary>
      <p>Each source compares two periods of the same length. A source counts as moving at 5 points or more, where points are 100 × (recent − earlier) ÷ their sum. “Rising together” means at least two sources rose and none fell. A dash means the number is missing, not zero.</p>
      {feed.sources.filter(({ id }) => id !== 'reddit-search').map((source) => <div key={source.id}>
        <b>{source.name}</b><small>{source.status === 'ok' ? 'Available' : 'Unavailable'}{source.range ? ` · ${source.range}` : ''}</small>
        <p>{source.coverage} {source.reason}</p>
      </div>)}
    </details> : null}
  </>
}
