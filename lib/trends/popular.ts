import type { Momentum } from './momentum'

// Ordering and wording for the topics on Trends and events.
type Row = {
  name: string
  category: string
  views: number[] | null
  social: number[] | null
  pattern: { label: string; reason: string }
  momentum: { 7: Momentum; 14: Momentum }
}
export type RankedTopic<T extends Row> = T & { now: number | null; change: number | null; posts: number | null }

export const SORTS = { signal: 'Strongest signal', growth: 'Fastest growth', views: 'Most views', posts: 'Most posts' } as const
export type TopicSort = keyof typeof SORTS

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

function compare(series: number[] | null, days: number): { now: number | null; change: number | null } {
  if (!series || series.length < 2 * days) return { now: null, change: null }
  const now = sum(series.slice(-days))
  const last = sum(series.slice(-2 * days, -days))
  return { now, change: last ? Math.round((now - last) * 1000 / last) / 10 : null }
}

export function rankTopics<T extends Row>(rows: T[], { term, category, span, sort }: { term: string; category: string; span: 7 | 14; sort: TopicSort }): RankedTopic<T>[] {
  const wanted = term.trim().toLowerCase()
  const value = (row: RankedTopic<T>): number => {
    switch (sort) {
      case 'signal': return row.momentum[span].rank
      case 'growth': return row.change ?? -Infinity
      case 'views': return row.now ?? -Infinity
      case 'posts': return row.posts ?? -Infinity
      default: {
        const exhaustive: never = sort
        return exhaustive
      }
    }
  }
  return rows
    .filter((row) => (!category || row.category === category) && row.name.toLowerCase().includes(wanted))
    .map((row) => ({ ...row, ...compare(row.views, span), posts: compare(row.social, 3).now }))
    .sort((a, b) => {
      const [left, right] = [value(a), value(b)]
      return left === right ? 0 : right - left
    })
}

const NAMES = { wikipedia: 'Wikipedia reading', mastodon: 'Mastodon posting', hn: 'Hacker News discussion' } as const

export function topicSummary(rows: readonly Pick<Row, 'name' | 'momentum'>[], span: 7 | 14): { title: string; advice: string } {
  const compared = rows.filter((row) => row.momentum[span].used >= 2)
  const [lead] = [...compared].sort((a, b) => b.momentum[span].rank - a.momentum[span].rank)
  if (!lead) return { title: 'Not enough to compare yet', advice: 'Ask your regulars before you plan a bigger batch.' }
  const { sources, up, down } = lead.momentum[span]
  const moving = (test: (points: number) => boolean) => sources.filter(({ points }) => points !== null && test(points)).map(({ provider }) => NAMES[provider]).join(' and ')
  const rising = moving((points) => points >= 5)
  const falling = moving((points) => points <= -5)
  if (rising && falling) return { title: `Mixed signals for ${lead.name}`, advice: `${rising} rose while ${falling} fell. Check recent orders before you change your batch size.` }
  if (up >= 2) return { title: `More interest in ${lead.name}`, advice: `${rising} rose. Try a small preorder before you make more.` }
  if (down >= 2) return { title: `Less interest in ${lead.name}`, advice: `${falling} fell. Confirm preorders before you commit to a big batch.` }
  if (rising) return { title: 'Nothing is clearly rising', advice: `Only ${rising} rose for ${lead.name}. Ask customers before you add a special.` }
  if (falling) return { title: 'Nothing is clearly rising', advice: `Only ${falling} fell for ${lead.name}. Check your orders before you cut a batch.` }
  return { title: 'Interest is steady', advice: 'Keep your quantities where they are.' }
}

// Saved with an idea, so she can see later why it looked promising.
export function topicEvidence(row: Pick<Row, 'momentum' | 'pattern'>, span: 7 | 14): string {
  const { direction, sources } = row.momentum[span]
  return [`${direction}.`, ...sources.map(({ provider, now, last, end }) =>
    `${NAMES[provider]} to ${end}: ${now === null ? 'unavailable' : `${now.toLocaleString('en-US')}, compared with ${(last ?? 0).toLocaleString('en-US')}`}.`), `${row.pattern.label}.`].join(' ')
}

export function pastDays(end: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) => new Date(Date.parse(end) - (count - 1 - index) * 86_400_000).toISOString().slice(0, 10))
}
