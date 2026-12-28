'use client'

import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { Idea, IdeaInput } from '@/lib/workspace/types'
import type { StartIdea } from './BakeryPlanner'
import { BakeryVideos } from './BakeryVideos'
import { PopularTopics } from './PopularTopics'
import { SavedIdeas } from './SavedIdeas'
import styles from './trends.module.css'

const VIEWS = { planner: 'Events and holidays', popular: 'Popular now', videos: 'Videos', ideas: 'Saved ideas' } as const
type View = keyof typeof VIEWS

export function TrendsHub({ ideas, today, planner }: {
  ideas: Idea[]
  today: string
  planner: (onIdea: StartIdea) => ReactNode
}) {
  const [view, setView] = useState<View>('planner')
  const [items, setItems] = useState(ideas)
  const [find, setFind] = useState('')
  const [start, setStart] = useState<{ idea: Idea | null; fields: Partial<IdeaInput> } | null>(null)

  // Other links, such as an event further down the page, leave the view as it is.
  useEffect(() => {
    function follow() {
      const name = window.location.hash.slice(1)
      if (Object.keys(VIEWS).includes(name)) setView(name as View)
    }
    follow()
    window.addEventListener('hashchange', follow)
    return () => window.removeEventListener('hashchange', follow)
  }, [])

  const onIdea = useCallback((fields: Partial<IdeaInput>) => {
    setStart({ idea: null, fields })
    window.location.hash = 'ideas'
  }, [])

  function content(): ReactNode {
    switch (view) {
      case 'planner': return planner(onIdea)
      case 'popular': return <PopularTopics key={find} today={today} find={find} onIdea={onIdea} />
      case 'videos': return <BakeryVideos ideas={items} today={today} onIdea={onIdea} />
      case 'ideas': return <SavedIdeas ideas={items} start={start} today={today} onChange={setItems} onStart={setStart} onFind={(topic) => {
        setFind(topic)
        window.location.hash = 'popular'
      }} />
      default: {
        const exhaustive: never = view
        return exhaustive
      }
    }
  }

  return <div className="ws-planner">
    <h1 tabIndex={-1}>Trends and events</h1>
    <nav className={styles.views} aria-label="Trends and events">
      {(Object.keys(VIEWS) as View[]).map((key) => (
        <a key={key} href={`#${key}`} aria-current={key === view ? 'true' : undefined} onClick={() => { if (key === 'popular') setFind('') }}>
          {VIEWS[key]}{key === 'ideas' && items.length ? ` (${items.length})` : ''}
        </a>
      ))}
    </nav>
    {content()}
  </div>
}
