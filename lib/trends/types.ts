export type SourceStatus = 'ok' | 'unavailable'

export type SignalRole = 'customer' | 'bakery' | 'context'

export type PatternKind = 'spike' | 'seasonal' | 'mixed' | 'steady' | 'unavailable'

export type ConfidenceLevel = 'high' | 'medium' | 'low' | 'unavailable'

export type TrendTopic = {
  name: string
  article: string
  tag: string
  category: string
  discussionQuery: string
  /** A post must name the product in its own text to be counted. */
  mention: RegExp
  /** Common other meanings of the same word. */
  notAbout?: RegExp
  occasionIds: string[]
}

export type SeriesStat = {
  now: number | null
  last: number | null
  change: number | null
  sampleSize: number
}

export type WikipediaSignal = {
  status: SourceStatus
  source: string
  article: string
  views: number[] | null
  start: string | null
  end: string | null
  sampleSize: number
  totalViews: number | null
  recent: SeriesStat
  reason: string | null
}

export type MastodonSignal = {
  status: SourceStatus
  source: string
  tag: string
  uses: number[] | null
  start: string | null
  end: string | null
  sampleSize: number
  totalUses: number | null
  recent: SeriesStat
  reason: string | null
}

export type BlueskyExample = { excerpt: string; date: string; likes: number; replies: number; url: string }

export type BlueskySignal = {
  status: SourceStatus
  source: string
  query: string
  /** Posts kept after filtering. Never a total for the network. */
  posts: number | null
  authors: number | null
  likeSum: number | null
  replySum: number | null
  /** Matches Bluesky returned before filtering. */
  returned: number
  /** More matches existed than the sample could hold. */
  capped: boolean
  /** Recent and large enough to support the confidence label. */
  adequate: boolean
  start: string
  end: string
  /** Oldest day the returned matches reach. Later than `start` when capped. */
  coversFrom: string | null
  checkedAt: string | null
  /** An earlier reading shown because the latest attempt failed. */
  stale: boolean
  examples: BlueskyExample[]
  reason: string | null
}

export type SeasonalSignal = {
  status: SourceStatus
  source: string
  inSeason: boolean
  occasions: Array<{ id: string; name: string; date: string; daysUntil: number }>
  reason: string | null
}

export type PatternResult = {
  kind: PatternKind
  label: string
  reason: string
}

export type ConfidenceResult = {
  level: ConfidenceLevel
  reason: string
  availableSources: number
  attemptedSources: number
}

export type TrendRow = {
  name: string
  article: string
  tag: string
  category: string
  views: number[] | null
  social: number[] | null
  customer: {
    wikipedia: WikipediaSignal
    bluesky: BlueskySignal
    seasonal: SeasonalSignal
  }
  bakery: {
    mastodon: MastodonSignal
  }
  pattern: PatternResult
  confidence: ConfidenceResult
}

export type SourceReport = {
  id: string
  role: SignalRole
  name: string
  status: SourceStatus
  sampleSize: number | null
  range: string | null
  coverage: string
  reason: string | null
}

export type OccasionEvent = {
  id: string
  name: string
  date: string
  daysUntil: number
  leadDays: number
  topics: string[]
  note: string
}

export type WeatherDay = {
  date: string
  tempMaxC: number | null
  tempMinC: number | null
  precipitationMm: number | null
  snowfallCm: number | null
  weatherCode: number | null
  summary: string
}

export type WeatherReport = {
  status: SourceStatus
  source: string
  location: null
  days: WeatherDay[]
  context: string | null
  reason: string | null
}

export type PopularReadingMatch = {
  article: string
  title: string
  views: number | null
  rank: number | null
  list: 'wikipedia-top' | 'wikipedia-mostread'
}

export type PopularReadingReport = {
  status: SourceStatus
  source: string
  asOf: string | null
  sampleSize: number
  matches: PopularReadingMatch[]
  reason: string | null
}

export type TrendsPayload = {
  rows: TrendRow[]
  asOf: string
  viewsEnd: string
  socialEnd: string
  sources: SourceReport[]
  demand: {
    occasions: OccasionEvent[]
    weather: WeatherReport
    popularReading: PopularReadingReport
  }
  notes: string[]
}

export type JsonFetcher = (url: string, timeoutMs?: number) => Promise<unknown>
