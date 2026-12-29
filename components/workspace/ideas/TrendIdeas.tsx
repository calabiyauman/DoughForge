'use client'

import { useEffect, useState } from 'react'
import { AskAbout, useAssistantReady } from '@/components/workspace/assistant/AskAbout'
import type { IdeaCard } from '@/lib/trends/publicIdeas'
import { campaignLink } from '@/lib/workspace/campaignLinks'
import styles from './ideas.module.css'

type Purpose = 'product' | 'post' | 'recipe' | 'photo' | 'make'

function Actions({ purpose, name }: { purpose: Purpose; name: string }) {
  switch (purpose) {
    case 'product':
      return <>
        <AskAbout about={name} prompt={`Help me plan ${name} as a new product, with a recipe, cost and price.`}>Plan with assistant</AskAbout>
        <a className="btn secondary" aria-label={`Add product: ${name}`} href={`/workspace/products?add=${encodeURIComponent(name)}`}>Add product</a>
      </>
    case 'recipe':
      return <AskAbout about={name} prompt={`Find a recipe for ${name} and work out what it would cost to make.`}>Find a recipe</AskAbout>
    case 'post':
      return <>
        <a className="btn secondary" aria-label={`Plan a post: ${name}`} href={campaignLink({ topic: name, title: name })}>Plan a post</a>
        <AskAbout about={name} prompt={`Write a social media post for my bakery about ${name}.`}>Write with assistant</AskAbout>
      </>
    case 'photo':
      return <AskAbout about={name} prompt={`Create a social media image of ${name} for my bakery.`}>Create image</AskAbout>
    case 'make':
      return <>
        <AskAbout about={name} prompt={`Help me plan a batch of ${name}, with a recipe, cost and price.`}>Plan a batch</AskAbout>
        <a className="btn secondary" aria-label={`Plan a post: ${name}`} href={campaignLink({ topic: name, title: name })}>Plan a post</a>
      </>
    default: {
      const unknown: never = purpose
      return unknown
    }
  }
}

export function TrendIdeas({ purpose, title = 'Ideas from public trends', intro }: { purpose: Purpose; title?: string; intro: string }) {
  const [result, setResult] = useState<{ ideas: IdeaCard[]; live: boolean } | null>(null)
  const [failed, setFailed] = useState(false)
  const canAsk = useAssistantReady()
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/workspace/trend-ideas', { signal: controller.signal, cache: 'no-store' })
      .then(response => response.ok ? response.json() : Promise.reject(new Error('unavailable')))
      .then(setResult)
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [])
  if ((purpose === 'photo' || purpose === 'recipe') && !canAsk) return null
  return (
    <section className="card" aria-labelledby={`ideas-${purpose}`}>
      <h2 id={`ideas-${purpose}`}>{title}</h2>
      <p>{intro}</p>
      {!result && !failed ? <p role="status" className="muted">Checking what people are reading and posting about…</p> : null}
      {failed ? <p className="muted">Trends couldn’t load right now.</p> : null}
      {result ? <>
        <ul className={styles.list}>
          {result.ideas.map(({ name, reason }) => (
            <li key={name}>
              <strong>{name}</strong>
              <p>{reason.charAt(0).toUpperCase() + reason.slice(1)}</p>
              <div className={styles.actions}><Actions purpose={purpose} name={name} /></div>
            </li>
          ))}
        </ul>
        <p className="muted">{result.live ? 'Based on public reading and posting activity and the season.' : 'Based on the season and popular bakery items.'}</p>
      </> : null}
      <div className={styles.more}>
        <a href="/workspace/trends">See all trends</a>
        <a href="/workspace/settings#trend-topics">Choose topics to follow</a>
      </div>
    </section>
  )
}
