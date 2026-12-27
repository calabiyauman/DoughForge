const trendMomentum = (() => {
  const names = { wikipedia: 'Wikipedia', mastodon: 'Mastodon', hn: 'Hacker News' }
  const units = { wikipedia: 'views', mastodon: 'tag uses', hn: 'threads' }
  const signed = n => n == null ? '—' : (n > 0 ? '+' : '') + n
  const score = m => m?.score == null ? 'Unscored' : `${signed(m.score)} pts`
  const sourceName = s => names[s.provider]
  const used = m => m.sources.filter(s => s.weight)
  const coverage = m => m.used === 1 ? sourceName(used(m)[0]) + ' only' : `${m.used}/${m.sources.length} platforms`
  const label = m => m ? `${coverage(m)} · ${m.used ? m.confidence + ' confidence' : 'Not enough data'}` : 'Refresh for momentum'
  const dates = day => fmt(day, { month: 'short', day: 'numeric', year: 'numeric' })
  const short = day => fmt(day, { month: 'short', day: 'numeric' })

  function summary(rows, key, region) {
    const signals = rows.filter(r => r.momentum?.[key])
    if (!signals.length) return '<p>Refresh for platform comparisons. Showing saved readings only.</p>'
    const compared = signals.filter(r => r.momentum[key].used >= 2)
    const lead = compared.slice().sort((a, b) => b.momentum[key].rank - a.momentum[key].rank)[0]
    const m = lead?.momentum[key]
    const rising = m && used(m).filter(s => s.points >= 5).map(sourceName).join(' and ')
    const falling = m && used(m).filter(s => s.points <= -5).map(sourceName).join(' and ')
    const title = !compared.length ? 'Too little overlap to compare'
      : rising && falling ? `Mixed signals for ${lead.name}`
      : m.up >= 2 ? `Shared rise for ${lead.name}`
      : m.down >= 2 ? `Interest is cooling for ${lead.name}`
      : 'No shared rise yet'
    const action = !compared.length ? 'Use individual counts as context. Check local requests before planning a batch.'
      : rising && falling ? `${rising} rose while ${falling} fell. Check recent orders before changing your batch size.`
      : m.up >= 2 ? `${rising} rose. Try a small preorder before increasing production.`
      : m.down >= 2 ? `${falling} fell. Confirm preorders before committing to a larger batch.`
      : rising ? `Only ${rising} rose for ${lead.name}. Check for customer requests before adding a special.`
      : falling ? `Only ${falling} fell for ${lead.name}. Check local orders before cutting a batch.`
      : 'Keep quantities steady. Look for a second source to confirm an increase before expanding a special.'
    const newest = signals.flatMap(r => r.momentum[key].sources.filter(s => s.now != null).map(s => s.end)).sort().at(-1)
    return `<section class="tm-summary">
      <div><small>Momentum · ${compared.length} of ${rows.length} topics with 2+ usable platforms</small>
        <h3>${esc(title)}</h3><p>${esc(action)}</p></div>
      <div><small>${newest ? `Latest window ends ${dates(newest)} UTC` : 'No complete periods available'}</small>
        <small>Global samples, not ${esc(region || 'local')} sales or search volume.</small>
        <details><summary>How to read the scores</summary>
          <p>Each source compares two equal periods: Wikipedia worldwide English reading (${key || 7} days), mastodon.social hashtag posting (3 days), and distinct Hacker News discussion threads via Algolia (28 days). Forum topics may have other meanings. Locations don’t filter these counts.</p>
          <p>Points = 100 × (recent − prior) ÷ their sum. ±5 points marks movement. The average uses relative weights up to 100, 85 and 65, respectively. At least 2 in each period and 100 views or 8 uses or threads combined are required. Weight rises from half at that minimum to full at twice it.</p>
          <p>Agreement needs two moving together with none opposed. A single usable or moving source, or a split, means low confidence. High needs three agreeing with at least 210 combined weight; other comparisons are moderate. Calendar dates, links and Bluesky samples have no vote.</p>
        </details></div></section>`
  }

  function breakdown(m) {
    if (!m) return ''
    return `<details class="tm-detail"><summary>${esc(m.direction)} · ${score(m)}</summary>
      <div class="tm-sources">${m.sources.map(s => `<div>
        <b>${sourceName(s)} · ${esc(s.query)}</b>
        <small>${s.now == null ? 'Unavailable' : `${num(s.now)} vs ${num(s.last)} ${units[s.provider]}`}</small>
        <small>${s.days} days to ${dates(s.end)} UTC vs prior ${s.days}</small>
        <small>${s.reason ? `${esc(s.reason)} · excluded` : `${signed(s.points)} pts · weight ${s.weight}`}</small>
      </div>`).join('')}</div></details>`
  }

  function note(m) {
    if (!m) return ''
    return `${m.direction} · ${score(m)} · ${label(m)}. ` + m.sources.map(s =>
      `${sourceName(s)} (${s.days} days to ${s.end}): ${s.now == null ? 'unavailable' : `${num(s.now)} vs ${num(s.last)} ${units[s.provider]}`}${s.reason ? ' · excluded' : ''}.`
    ).join(' ')
  }

  function radar(rows, span, order, region) {
    if (order === 'Momentum') rows = rows.slice().sort((a, b) => (b.momentum?.[span]?.rank ?? -999) - (a.momentum?.[span]?.rank ?? -999))
    return summary(rows, span, region) + `<section class="panel tm-list">
      ${rows.map(r => {
        const m = r.momentum?.[span]
        const forum = m?.sources.find(s => s.provider === 'hn')
        return `<div class="tm-row">
          <div class="tm-product">${btn(esc(r.name), 'inspectTopic(' + r.i + ')', 'link')}
            <small>${esc(r.category)} · ${num(r.reserved)} reserved</small></div>
          <div class="tm-verdict">${breakdown(m)}<small>${esc(label(m))}</small></div>
          <div><small>Wikipedia · ${span}d</small><b>${num(r.now)}</b> <small>${r.now == null ? 'Unavailable' : pct(r.change)}</small></div>
          <div><small>Mastodon · 3d</small><b>${num(r.socialN)}</b><small>vs ${num(stat(r.social, 3).last)}</small></div>
          <div><small>HN threads · 28d</small><b>${num(forum?.now)}</b><small>vs ${num(forum?.last)}</small></div>
          <div class="tm-spark"><small>Views · 28d</small>${spark(r.views)}</div>
          ${btn(tracked(r.name) ? 'Saved' : 'Save', 'trackTopic(' + r.i + ')', tracked(r.name) ? 'active' : '')}
        </div>`
      }).join('')}</section><small>HN = Hacker News. Open a verdict for dates, exclusions and weights. Select a product for reading history, seasonal patterns and campaign planning.</small>`
  }

  function planner(rows, report, region, button) {
    const ordered = rows.slice().sort((a, b) => (b.momentum?.[0]?.rank ?? -999) - (a.momentum?.[0]?.rank ?? -999))
    const history = report.windows.slice(1)
    return summary(rows, 0, region) + `<div class="tm-list">${ordered.map(r => `<div class="tm-pick">
      <b>${esc(r.name)}</b><div>${breakdown(r.momentum?.[0])}<small>${esc(label(r.momentum?.[0]))}</small></div>
      ${button('draft:' + report.rows.indexOf(r), 'Plan campaign', 'class="link"')}</div>`).join('')}</div>
      <h3>Holiday weeks in context</h3>
      <p>Each seven-day period ends on the date shown (UTC) and compares with the prior week. Views are worldwide English Wikipedia. Open a past verdict to see that week’s Hacker News sample. Mastodon has no historical archive here.</p>
      <div class="tp-matrix tp-heading"><b>Topic</b><b>Views now<small>${dates(report.windows[0].end)}</small></b>
        ${history.map(w => `<b>${w.end.slice(0, 4)}<small>${short(w.week)} – ${short(w.end)}</small></b>`).join('')}</div>
      ${ordered.map(r => `<div class="tp-matrix"><div><a target="_blank" rel="noopener noreferrer" href="https://en.wikipedia.org/wiki/${encodeURIComponent(r.article)}">${esc(r.name)}</a></div>
        ${r.values.map((v, i) => {
          const m = r.momentum?.[i]
          return `<div><span>${i ? '' : 'Now · '}${dates(report.windows[i].end)}</span>
            ${v ? `<strong>${num(v.now)} views</strong><small>${pct(v.change)} vs ${num(v.last)}</small>` : '<small>Views unavailable</small>'}
            ${i && m ? `<small>${esc(coverage(m))}</small>${breakdown(m)}` : ''}</div>`
        }).join('')}</div>`).join('')}`
  }
  return { radar, planner, label, note }
})()
