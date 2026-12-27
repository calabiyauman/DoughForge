import type { Momentum } from '@/lib/trends/momentum'
import type { holidayReport } from '@/lib/trends/momentumApi'

const units = { wikipedia: 'English Wikipedia views', mastodon: 'mastodon.social tag uses', hn: 'Hacker News threads' }
const names = { wikipedia: 'Wikipedia', mastodon: 'Mastodon', hn: 'Hacker News' }
type Rows = Awaited<ReturnType<typeof holidayReport>>['rows']

function verdict(m: Momentum) {
  const only = m.sources.find(s => s.weight)
  const coverage = m.used === 1 && only ? names[only.provider] + ' only' : `${m.used}/${m.sources.length} platforms`
  if (m.score === null) return 'Insufficient evidence'
  return `${m.direction} · ${m.score > 0 ? '+' : ''}${m.score} pts · ${coverage} · ${m.confidence} confidence`
}

export function HolidayMomentum({ rows, region }: { rows: Rows; region: string }) {
  const ordered = rows.filter(row => row.momentum?.[0]).sort((a, b) => b.momentum[0].rank - a.momentum[0].rank)
  if (!rows.length) return null
  const rise = ordered.find(({ momentum: [m] }) => m.up >= 2 && !m.down)
  const fall = ordered.find(({ momentum: [m] }) => m.down >= 2 && !m.up)
  const conflict = ordered.find(({ momentum: [m] }) => m.up && m.down)
  return <>
    <p><strong>{rise ? `Shared rise for ${rise.name}. Test a small preorder first.`
      : fall ? `Interest is cooling for ${fall.name}. Confirm orders before committing to a larger batch.`
      : conflict ? `Mixed signals for ${conflict.name}. Check local orders before changing quantities.`
      : 'No shared rise yet. Check local requests before expanding a special.'}</strong></p>
    <small>Global signals, not {region || 'local'} sales or search volume. {ordered.filter(r => r.momentum[0].used >= 2).length} of {rows.length} topics have two or more usable platforms.</small>
    {ordered.map(r => <details key={r.article}>
      <summary><b>{r.name}</b> · {verdict(r.momentum[0])}</summary>
      {r.momentum.map((m, i) => <div key={i}>
        <b>{i ? `Holiday week ending ${m.sources[0].end} · ${verdict(m)}` : 'Current vs previous period'}</b>
        {m.sources.map(s => <small key={s.provider}>
          {units[s.provider]} · {s.query} · {s.days} days through {s.end} UTC · {s.now == null ? 'Unavailable' : `${s.now} vs ${s.last}`}
          {' · '}{s.reason ? s.reason + ' (excluded)' : `${s.points} pts · weight ${s.weight}`}
        </small>)}
      </div>)}
    </details>)}
    <details>
      <summary>How momentum works</summary>
      <small>Global English Wikipedia reading (7 days), mastodon.social posts (3 days), and distinct Hacker News threads via Algolia (28 days) each compare against the prior equal period. Past holiday weeks use 7-day reading and forum counts only. Forum terms can be ambiguous.</small>
      <small>Points = 100 × (recent − prior) ÷ their sum. At least 2 in each period and 100 views or 8 uses or threads combined are required. Weights rise from half to full (100, 85, 65 respectively) at twice that minimum. The weighted average is not percentage growth.</small>
      <small>At ±5 points a source is moving. A split or just one moving source gives low confidence. High requires all three agreeing with at least 210 combined weight. Other multi-source comparisons are moderate. Google Trends is a manual link only.</small>
    </details>
    <strong>Worldwide English Wikipedia views only</strong>
    <small>Current and three completed holiday weeks vs the preceding seven days (UTC). Current views lag two days. Topic matches are suggestions.</small>
  </>
}
