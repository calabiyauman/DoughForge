import { categories, knownFor, productNames, recommend, type Preferences } from '@/public/bakery-specialties/preferences.js'
import { occasionsAround } from './seasonal'
import { TREND_TOPICS } from './topics'
import type { TrendsPayload } from './types'

export type PublicIdea = {
  name: string
  category: string
  reason: string
  readingChange: number | null
  postingChange: number | null
  publicPosts: number | null
  likes: number | null
  inSeason: boolean
  score: number
}

const clamp = (value: number | null) => value === null ? 0 : Math.max(-50, Math.min(100, value))

export function publicIdeas(payload: TrendsPayload): PublicIdea[] {
  return payload.rows.map(row => {
    const { wikipedia, bluesky, seasonal } = row.customer
    const readingChange = wikipedia.recent.change
    const postingChange = row.bakery.mastodon.recent.change
    const publicPosts = bluesky.status === 'ok' ? bluesky.posts : null
    const likes = bluesky.status === 'ok' ? bluesky.likeSum : null
    const reasons: string[] = []
    if (seasonal.inSeason && seasonal.occasions[0]) reasons.push(`in season for ${seasonal.occasions[0].name}`)
    if (readingChange !== null && readingChange > 0) reasons.push(`Wikipedia reading up ${Math.round(readingChange)}%`)
    if (postingChange !== null && postingChange > 0) reasons.push(`bakery posts up ${Math.round(postingChange)}%`)
    if (publicPosts) reasons.push(`${publicPosts} recent public posts${likes ? ` with ${likes} likes` : ''}`)
    const score = clamp(readingChange) + clamp(postingChange) / 2 + (seasonal.inSeason ? 40 : 0)
      + Math.min(30, (publicPosts ?? 0) / 2) + Math.min(20, (likes ?? 0) / 10)
    return {
      name: row.name, category: row.category, reason: reasons.join(', ') || 'steady public interest',
      readingChange, postingChange, publicPosts, likes, inSeason: seasonal.inSeason, score: Math.round(score),
    }
  }).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
}

// Seasonal ideas that need no network.
export function seasonalIdeas(now: Date): { name: string; occasion: string; date: string }[] {
  const ideas: { name: string; occasion: string; date: string }[] = []
  for (const occasion of occasionsAround(now)) {
    if (occasion.daysUntil < 0) continue
    for (const topic of TREND_TOPICS.filter(entry => entry.occasionIds.includes(occasion.id))) {
      if (!ideas.some(idea => idea.name === topic.name)) ideas.push({ name: topic.name, occasion: occasion.name, date: occasion.date })
    }
  }
  return ideas
}

export type IdeaCard = { name: string; reason: string }

// Ideas for pages that have no sales or products yet. The bakery's own choices come first.
export function ideaCards(payload: TrendsPayload | null, prefs: Preferences, now: Date, limit = 6): { ideas: IdeaCard[]; live: boolean } {
  const choices = prefs.categories.length || prefs.items.length ? prefs
    : { ...prefs, categories: knownFor(prefs).filter(name => categories.includes(name)), items: knownFor(prefs).filter(name => productNames.includes(name)) }
  const live = payload ? publicIdeas(payload).filter(idea => idea.readingChange !== null || idea.postingChange !== null || idea.publicPosts !== null) : []
  if (live.length) {
    const ranked = recommend(live, choices).rows
    return { live: true, ideas: (ranked.length ? ranked : live).slice(0, limit).map(({ name, reason }) => ({ name, reason })) }
  }
  const seasonal = seasonalIdeas(now).map(({ name, occasion }) => ({ name, reason: `coming up for ${occasion}` }))
  const fallback = TREND_TOPICS.filter(topic => !seasonal.some(idea => idea.name === topic.name)).map(({ name }) => ({ name, reason: 'a popular bakery favorite' }))
  const ranked = recommend([...seasonal, ...fallback], choices).rows
  return { live: false, ideas: (ranked.length ? ranked : [...seasonal, ...fallback]).slice(0, limit) }
}
