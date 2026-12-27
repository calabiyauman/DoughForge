import { addCalendarDays } from './dates'
import type { SeriesStat } from './types'

export type Provider = 'wikipedia' | 'mastodon' | 'hn'
type Pair = Pick<SeriesStat, 'now' | 'last'>
export type Observation = {
  provider: Provider
  query: string
  days: number
  end: string
  pair: Pair | null
  reason?: string
}

// Weights are editorial reliability choices, not conversions between units.
// The short tag pulse and niche forum are weaker than broad reading data.
const reliability = { wikipedia: 1, mastodon: 0.85, hn: 0.65 }
const minTotal = { wikipedia: 100, mastodon: 8, hn: 8 }
const roundPoints = (value: number) => Math.sign(value) * Math.round(Math.abs(value)) || 0

function measure({ provider, query, days, end, pair, reason }: Observation) {
  const valid = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0
  const dates = { start: addCalendarDays(end, 1 - 2 * days), week: addCalendarDays(end, 1 - days), end, days }
  const source = { provider, query, ...dates }
  if (!pair || !valid(pair.now) || !valid(pair.last)) {
    return { ...source, now: null, last: null, reason: reason || 'Incomplete or unavailable', points: null, weight: 0 }
  }
  const { now, last } = pair
  const total = now + last
  const floor = minTotal[provider]
  if (Math.min(now, last) < 2 || total < floor) {
    return { ...source, now, last, reason: !last ? 'No baseline' : 'Thin sample', points: null, weight: 0 }
  }
  // Symmetric, bounded movement: 10→20 and 20→10 contribute opposite points.
  // Ramp from half to full weight between the sample floor and twice that size.
  const points = roundPoints(100 * (now - last) / total)
  const weight = Math.round(100 * reliability[provider] * Math.min(1, total / (2 * floor)))
  return { ...source, now, last, reason: null, points, weight }
}

export function momentum(observations: Observation[]) {
  // Only one vote per platform, even if another feed from it is later added.
  const sources = Array.from(new Map(observations.map(item => [item.provider, measure(item)])).values())
  const eligible = sources.filter(s => s.points !== null)
  const used = eligible.length
  const up = eligible.filter(s => s.points! >= 5).length
  const down = eligible.filter(s => s.points! <= -5).length
  const weight = eligible.reduce((sum, s) => sum + s.weight, 0)
  const score = weight ? roundPoints(eligible.reduce((sum, s) => sum + s.points! * s.weight, 0) / weight) : null
  const direction = !used ? 'Insufficient evidence'
    : up && down ? 'Conflicting signals'
    : up >= 2 ? 'Rising together'
    : down >= 2 ? 'Falling together'
    : up ? 'One source rising'
    : down ? 'One source falling'
    : 'Little movement'
  const confidence = !used ? 'None'
    : used < 2 || (up && down) || up + down === 1 ? 'Low'
    : used === 3 && (up === 3 || down === 3) && weight >= 210 ? 'High' : 'Moderate'
  // Leave more than the entire score range between tiers. A single source
  // cannot outrank two, and corroborated declines also deserve attention.
  const tier = used < 2 ? used : up && down ? 3 : up >= 2 ? 5 : down >= 2 ? 4 : 2
  const rank = tier * 201 + (tier === 4 ? -(score ?? 0) : score ?? 0)
  return { direction, confidence, score, used, up, down, rank, sources }
}

export type Momentum = ReturnType<typeof momentum>
