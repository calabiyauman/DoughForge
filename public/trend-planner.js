const trendPlanner = (() => {
  let calendar, anchor, picked, calendarError = false, busy = false
  let period = 'Month', scanning = false
  const scanErrors = new Map()
  const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const localDay = zone => new Intl.DateTimeFormat('en-CA', { timeZone: zone || browserZone }).format(new Date())
  let national
  let loadedDay
  const locations = () => state.plannerLocations || []
  const business = () => locations().find(l => l.zip === state.plannerZip)
  const locationName = l => `${l.label} · ${l.zip}`
  const reports = new Map()
  const region = () => /^[A-Z]{2}$/.test(business()?.plan?.region) ? business().plan.region : ''
  const weather = () => {
    const area = business()?.plan?.area
    if (!area) return 'Add a US location in Planner for weather.'
    if (!area.forecast.length || Date.now() - Date.parse(area.weatherAt) > 3600000) return 'Weather unavailable. Check listings in Planner to refresh.'
    return link('NWS · ' + (area.city || area.zip), area.weatherUrl) + ' · ' + esc(area.forecast.join(' · '))
  }
  const short = day => fmt(day, { month: 'short', day: 'numeric' })
  const full = day => fmt(day, { month: 'short', day: 'numeric', year: 'numeric' })
  const range = (a, b) => a === b ? full(a) : (a.slice(0, 4) === b.slice(0, 4) ? short(a) : full(a)) + ' – ' + full(b)
  const iso = d => d.toISOString().slice(0, 10)
  const link = (text, url) => /^https:\/\//i.test(url) ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)} ↗</a>` : ''
  const button = (action, label, attr = '') => `<button type="button" data-planner="${action}" ${attr}>${label}</button>`

  function bounds() {
    const d = new Date(anchor + 'T12:00Z')
    if (period === 'Month') d.setUTCDate(1)
    else d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7))
    const start = iso(d)
    if (period === 'Month') d.setUTCMonth(d.getUTCMonth() + 1)
    else d.setUTCDate(d.getUTCDate() + 7)
    const next = iso(d)
    d.setUTCDate(d.getUTCDate() - 1)
    return { start, end: iso(d), next }
  }

  async function get(query = '') {
    const res = await fetch('/api/trends/planner' + query, { signal: AbortSignal.timeout(12000) })
    if (!res.ok) throw Error()
    return res.json()
  }

  async function loadCalendar() {
    if (busy) return
    busy = true
    calendarError = false
    try {
      const data = await get('?timezone=' + encodeURIComponent(browserZone))
      if (!data.events?.length || !Array.isArray(data.guide?.listings)) throw Error()
      national = data
      switchCalendar()
      queueMicrotask(checkSaved)
    } catch {
      calendarError = true
    } finally {
      busy = false
      redraw()
    }
  }

  async function loadReport(id) {
    if (reports.has(id)) return
    reports.set(id, { loading: true })
    try {
      const report = await get('?holiday=' + encodeURIComponent(id))
      if (report.id !== id || !report.rows?.length || report.windows?.length !== 4) throw Error()
      reports.set(id, { report, expires: Date.now() + (report.complete ? 3600000 : 60000) })
    } catch {
      reports.set(id, { expires: Date.now() + 60000 })
    }
    const target = $('#holiday-report')
    if (target && picked?.id === id) target.innerHTML = comparison(picked)
  }

  function comparison(event) {
    const entry = reports.get(event.id)
    const retry = button('retry', 'Retry readings', 'class="link"')
    if (entry?.expires <= Date.now()) reports.delete(event.id)
    if (!reports.has(event.id)) queueMicrotask(() => loadReport(event.id))
    if (!reports.has(event.id) || entry.loading) return '<p>Checking current and past holiday weeks…</p>'
    const report = entry.report
    if (!report) return `<p>Readings unavailable. Calendar and booth details still work. ${retry}</p>`
    const { rows, banner } = window.studioSpecialties?.(report.rows) ?? { rows: report.rows, banner: '' }
    if (!rows.length) return banner
    return `${banner}${trendMomentum.planner(rows, report, region(), button)}
    <small>Three latest completed holiday weeks · Wikipedia and discussion lag two UTC days.
      ${link('Wikimedia Pageviews', 'https://pageviews.wmcloud.org/?project=en.wikipedia.org&platform=all-access&agent=user&pages=' + encodeURIComponent(rows.map(r => r.article).join('|')))}
      ${report.complete ? '' : ' Missing days are not counted as zero. ' + retry}</small>`
  }

  function switchCalendar() {
    const local = business()?.plan?.calendar
    calendar = local && local.today === localDay(local.timezone) ? { ...local, guide: national.guide } : national
    loadedDay = localDay(calendar.timezone)
    anchor = calendar.today
    picked = null
  }

  async function updateLocation(location, formStatus) {
    const { zip } = location
    scanErrors.delete(zip)
    try {
      const response = await fetch('/api/trends/events', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ zip, miles: location.radius, stretch: location.stretch, enabled: true, timezone: browserZone }),
        credentials: 'omit', signal: AbortSignal.timeout(12000),
      })
      const plan = await response.json()
      if (formStatus && (!formStatus.isConnected || !dlg.open)) return
      const scan = plan.area
      if (!response.ok || scan?.zip !== zip || !Array.isArray(scan.near)) {
        scanErrors.set(zip, plan.error || 'Scan unavailable.')
        return
      }
      const prior = location.plan?.area
      if (!formStatus && prior?.scanned && (!scan.scanned || (scan.partial && !prior.partial))) {
        scanErrors.set(zip, 'Incomplete scan. Retaining previous listings.')
        return
      }
      if (prior && prior.scanned !== scan.scanned && !prior.partial && !scan.partial) {
        const existing = new Set([...prior.near, ...prior.stretch].map(e => e.url))
        location.added = [...scan.near, ...scan.stretch].filter(e => e.url && !existing.has(e.url)).map(e => e.url)
      }
      location.plan = plan
      if (formStatus) {
        state.plannerLocations = [...locations().filter(l => l.zip !== location.original), location]
        delete location.original
        state.plannerZip = zip
      }
      if (location === business()) switchCalendar()
    } catch {
      scanErrors.set(zip, 'Scan unavailable. Check your connection and retry.')
    }
  }

  async function checkSaved(force = false) {
    if (scanning || !calendar || page !== 'Trends' || tab !== 'Planner') return
    // Locations saved before the NWS opt-in must be explicitly updated first.
    const pending = locations().filter(l => l.plan && (force ? l === business() :
      l.plan.calendar.today !== localDay(l.plan.calendar.timezone) ||
      (l === business() && Date.now() - Date.parse(l.plan.area.weatherAt) > 3600000)))
    if (!pending.length) return
    scanning = true
    redraw()
    for (const location of pending) await updateLocation(location)
    scanning = false
    save()
  }

  function addLocation(previous) {
    modal(title(previous ? 'Edit business location' : 'Add business location') +
      field('label', 'Location name', previous?.label || '', 'text', 'required maxlength=45 placeholder="Downtown bakery"') +
      field('zip', 'US ZIP code', previous?.zip || '', 'text', 'required inputmode=numeric pattern="[0-9]{5}" maxlength=5') +
      field('radius', 'Usual miles one way', previous?.radius || 25, 'number', 'required min=1 max=200') +
      field('stretch', 'Maximum miles for standout events (optional)', previous?.stretch || '', 'number', 'min=2 max=200') +
      '<small>Generating a calendar allows ZIP lookups by Suumer and Zippopotam.us and a rounded ZIP center lookup by the National Weather Service. Public listings may refresh monthly for 90 days after use. Names stay in this browser.</small>' +
      '<p id="tp-add-status" role="status"></p><button class="primary">Generate calendar</button>', async values => {
        if (scanning) return
        const status = $('#tp-add-status')
        const label = values.label.trim()
        if (!label) { status.textContent = 'Enter a location name.'; return }
        if (locations().some(l => l !== previous && l.zip === values.zip)) { status.textContent = 'That ZIP is already saved. Select it from Business location.'; return }
        if (values.stretch && Number(values.stretch) <= Number(values.radius)) { status.textContent = 'Extra travel must exceed your usual miles.'; return }
        scanning = true
        status.textContent = 'Checking markets and festivals…'
        const submit = dlg.querySelector('button.primary')
        submit.disabled = true
        await updateLocation({ zip: values.zip, original: previous?.zip, label, radius: Number(values.radius), stretch: Number(values.stretch) || null }, status)
        scanning = false
        submit.disabled = false
        if (!status.isConnected || !dlg.open) return redraw()
        if (scanErrors.has(values.zip)) { status.textContent = scanErrors.get(values.zip); return }
        dlg.close()
        save()
      })
  }

  function locationControls() {
    const active = business()
    const disabled = scanning ? 'disabled' : ''
    const scan = active?.plan?.area
    return `<div class="tp-location">
      <div class="tp-actions">
        <label>Business location<select id="tp-business" ${disabled}>
          <option value="">US holidays only</option>
          ${locations().map(l => `<option value="${esc(l.zip)}" ${l === active ? 'selected' : ''}>${esc(locationName(l))}</option>`).join('')}
        </select></label>
        ${button('add', 'Add location', disabled)}
        ${active ? button('edit', 'Edit limits', disabled) + (scan ? button('check', 'Check listings', disabled) : '') + button('remove', 'Remove', 'class="danger" ' + disabled) : ''}
      </div>
      <small role="status">${scanning ? 'Checking saved locations…' : scan ?
        `${esc(scanErrors.get(active.zip) || active.plan.notice)} ${active.radius} mi usual${active.stretch ? ' · ' + active.stretch + ' mi maximum' : ''}.
        ${scan.scanned ? `Last scan: ${full(scan.scanned)} · events through ${full(scan.through)}.` : ''}
        ${scan.background ? 'Queued for monthly scans.' : 'Checks monthly when you open Planner.'}
        ${scan.partial ? 'Some feeds unavailable.' : ''} ${scan.capped ? 'High volume: showing a sample.' : ''}
        ${scan.scanned?.slice(0, 7) < calendar.today.slice(0, 7) ? 'Showing older results.' : ''}<br>${weather()}` :
        active ? 'Choose Edit limits to enable the updated event and weather lookups.' :
        'Add your US business ZIP for a local calendar and monthly event checks.'}</small>
      <small>Browser demo only. <a href="/workspace/trends">Open signed-in bakery trends →</a></small>
    </div>`
  }

  function listings() {
    const active = business()
    const area = active?.plan?.area
    if (!area) return []
    return ['near', 'stretch', 'updates'].flatMap(group => area[group]
      .filter(e => !e.start || (e.end || e.start) >= calendar.today)
      .map(e => ({ ...e, group, status: e.url && active.added?.includes(e.url) ? 'New lead' :
        e.status === 'Apply now' && active.plan.calendar.today !== calendar.today ? 'Recheck availability' : e.status })))
  }

  function agenda(start, end, leads) {
    const entries = []
    const inPeriod = day => day >= start && day <= end
    calendar.events.forEach(event => {
      if (event.date < start || event.planFrom > end) return
      const holiday = inPeriod(event.date)
      entries.push({
        day: holiday ? event.date : event.planFrom,
        label: holiday ? 'Holiday' : event.planFrom < start || event.planFrom < calendar.today ? 'Planning underway' : 'Start planning',
        text: event.name, action: 'holiday:' + event.date,
      })
    })
    leads.forEach((lead, i) => {
      const target = { text: lead.name, action: 'lead:' + i }
      if (lead.start && lead.start <= end && (lead.end || lead.start) >= start) {
        entries.push({ ...target, day: lead.start, label: lead.county ? 'Event · ' + lead.status : lead.status + ' · ' + lead.miles + ' mi' })
      }
      for (const m of lead.milestones) {
        if (inPeriod(m.date)) entries.push({ ...target, day: m.date, label: m.label })
      }
    })
    if (!entries.length) return '<small>No listed dates this ' + period.toLowerCase() + '. Look ahead or check the full vendor guide below.</small>'
    const ordered = entries.sort((a, b) => a.day.localeCompare(b.day))
    const list = items => `<div class="tp-agenda">${items.map(e =>
      button(e.action, `<b>${e.day < start ? 'Ongoing' : short(e.day)}</b><span>${esc(e.text)}<small>${esc(e.label)}</small></span>`)).join('')}</div>`
    return list(ordered.slice(0, 6)) + (ordered.length > 6
      ? `<details><summary>Show ${ordered.length - 6} more dates</summary>${list(ordered.slice(6))}</details>` : '')
  }

  function vendors(leads) {
    const { checked, stale } = calendar.guide
    const active = business()
    if (!active?.plan) return `<section class="panel stack" id="tp-vendors" tabindex="-1"><h2>Local vendor opportunities</h2>
      <p>Choose a US location and travel limits to find events, application dates and known fees.</p>${button(active ? 'edit' : 'add', active ? 'Edit limits' : 'Add location')}</section>`
    const titles = { near: `Within ${active.radius} miles`, stretch: `Worth a longer trip? · over ${active.radius} to ${active.stretch} miles`, updates: 'Pending or unavailable nearby' }
    return `<section class="panel stack" id="tp-vendors" tabindex="-1">
      <h2>Events near ${esc(locationName(active))}</h2>
      <p>Food applications first, then leads to verify. We prioritize organizer audience evidence, fit, scale, cutoffs and distance. Extra trips need organizer evidence or a sourced food-themed series with at least three dates. Repeats don’t measure popularity.</p>
      <small>${link('Suumer', 'https://suumer.com/')} listings aren’t confirmed openings. Approximate straight-line miles, not driving miles. ${link('ZIP centers via GeoNames', 'https://www.geonames.org/')}</small>
      ${leads.some(l => l.county) ? `<p>Organizer pages checked ${full(checked)}. ${stale ? 'This guide is over 30 days old. ' : ''}Confirm space, licensing and total fees directly. No registration happens here.</p>` : ''}
      ${Object.keys(titles).map(group => {
        const subset = leads.filter(l => l.group === group)
        if (group === 'stretch' && !active.stretch || group === 'updates' && !subset.length) return ''
        return `<h3>${esc(titles[group])}</h3>` + (!subset.length ? '<p>No matching leads in this sample. Check again next month or edit limits.</p>' :
      `<div class="tp-guide">${subset.map(lead => { const i = leads.indexOf(lead); return `<section id="tp-lead-${i}" tabindex="-1">
        <small class="${lead.status === 'Apply now' || lead.status === 'New lead' ? 'gain' : ''}"><b>${esc(lead.status)}</b> · ~${lead.miles.toFixed(1)} mi ${lead.county ? '' : '· Suumer'}</small>
        <h3>${esc(lead.name)}</h3>
        <p>${esc(lead.why)}</p>
        <div>${lead.end ? range(lead.start, lead.end) : lead.start ? 'Starts ' + full(lead.start) : '2027 dates unconfirmed'}<small>${esc(lead.place)}</small></div>
        ${lead.milestones.map(m => `<b>${esc(m.label)}: ${full(m.date)}${m.date < calendar.today ? ' (passed)' : ''}</b>`).join('')}
        <strong>${esc(lead.fee)}</strong><p>${esc(lead.note)}</p>
        <div class="tp-actions">${lead.links.map(([text, url]) => link(text, url)).join('')}${button('save:' + i, 'Save idea')}</div>
      </section>` }).join('')}</div>`)
      }).join('')}
    </section>`
  }

  function html() {
    if (calendar && loadedDay !== localDay(calendar.timezone)) {
      calendar = null
      picked = null
      reports.clear()
    }
    if (!calendar) {
      if (!calendarError && !busy) queueMicrotask(loadCalendar)
      return `<div id="tp" class="panel" role="status">${calendarError ? 'Calendar unavailable. ' + button('reload', 'Try again') : 'Loading planner…'}</div>`
    }
    const { start, end } = bounds()
    const leads = listings()
    const active = business()
    const open = leads.filter(item => item.status === 'Apply now')
    const deadline = open.flatMap(item => item.milestones).filter(m => m.date >= calendar.today)
      .sort((a, b) => a.date.localeCompare(b.date))[0]
    const title = period === 'Month' ? fmt(start, { month: 'long', year: 'numeric' }) : range(start, end)
    picked ??= calendar.events.find(e => e.date >= start)
    return `<div id="tp" class="stack">
      <section class="panel stack">
        ${locationControls()}
        <div class="between"><h2 aria-live="polite">${title}</h2><div class="tp-actions">
          ${['Week', 'Month'].map(p => button(p, p, `aria-pressed="${p === period}"`)).join('')}
          ${button('prev', icon('left'), `aria-label="Previous ${period}" ${start <= calendar.today ? 'disabled' : ''}`)}
          ${button('today', 'Today')}
          ${button('next', icon('right'), `aria-label="Next ${period}" ${end >= calendar.end ? 'disabled' : ''}`)}
        </div></div>
        ${agenda(start, end, leads)}
        <div class="between"><div><small>${esc(calendar.timezone)} · ${esc(active ? locationName(active) : 'US holidays')}</small>
          ${active ? `<b>${leads.filter(l => !l.county).length} local leads · ${leads.filter(l => l.status === 'New lead').length} new</b><br>` : ''}
          ${open.length ? `<b>${open.length} open at last check</b>${deadline ? ' · Next cutoff: ' + full(deadline.date) : ''}`
            : '<small>Check with organizers for openings.</small>'}</div>
          ${button('vendors', 'Local events & fees ↓', 'class="primary"')}</div>
      </section>
      <section class="panel stack">
        <div class="between"><h2>Holiday trends</h2>
          <select id="tp-holiday" aria-label="Choose a holiday">${picked ? '' : '<option selected disabled>Choose a holiday</option>'}${calendar.events.map(e =>
            `<option value="${e.date}" ${e === picked ? 'selected' : ''}>${esc(e.name)} · ${full(e.date)}</option>`).join('')}</select></div>
        ${picked ? `<small>${picked.date > end ? 'Looking ahead · ' : ''}Suggested planning start: ${full(picked.planFrom)} · Holiday: ${full(picked.date)}</small>
          <div id="holiday-report" aria-live="polite">${comparison(picked)}</div>` : '<p>No more holidays listed in this period. Choose another date above.</p>'}
      </section>
      ${vendors(leads)}
    </div>`
  }

  function redraw() {
    const host = $('#tp')
    if (!host) return
    const focus = document.activeElement
    const selector = focus.dataset.planner ? `[data-planner="${focus.dataset.planner}"]` : focus.id ? '#' + CSS.escape(focus.id) : ''
    host.outerHTML = html()
    if (selector) $('#tp ' + selector)?.focus({ preventScroll: true })
  }

  function jump(selector) {
    const node = $(selector)
    node.focus({ preventScroll: true })
    node.scrollIntoView({ block: 'start' })
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && $('#tp') && !scanning && calendar && loadedDay !== localDay(calendar.timezone)) redraw()
  })
  document.addEventListener('change', e => {
    if (e.target.id === 'tp-business') { state.plannerZip = e.target.value; switchCalendar(); save(); return checkSaved() }
    if (e.target.id === 'tp-holiday') {
      anchor = e.target.value
      picked = calendar.events.find(item => item.date === anchor)
    } else return
    redraw()
  })
  document.addEventListener('click', e => {
    const control = e.target.closest('#tp [data-planner]')
    if (!control) return
    const [action, key] = control.dataset.planner.split(':')
    if (action === 'add') return addLocation()
    if (action === 'edit') return addLocation(business())
    if (action === 'check') return checkSaved(true)
    if (action === 'remove') {
      if (!confirm('Remove this location and its local calendar from this browser?')) return
      state.plannerLocations = locations().filter(l => l !== business())
      state.plannerZip = locations()[0]?.zip || ''
      switchCalendar()
      return save()
    }
    if (action === 'vendors') return jump('#tp-vendors')
    if (action === 'lead') return jump('#tp-lead-' + key)
    if (action === 'save') {
      const lead = listings()[key]
      return idea(-1, { name: lead.name.slice(0, 76) + ' ' + (lead.county ? '2027' : lead.start), url: lead.links[0][1],
        notes: [lead.place, [...new Set([lead.start, lead.end].filter(Boolean))].join(' – ') || 'Dates pending',
          lead.status + ' as of ' + (lead.county ? calendar.guide.checked : business().plan.area.scanned),
          ...(!lead.county ? ['Via Suumer: ' + lead.url] : []), ...lead.milestones.map(m => m.label + ': ' + m.date),
          lead.fee, lead.note].join('\n') })
    }
    if (action === 'draft') {
      const row = reports.get(picked.id).report.rows[key]
      editing = { ...blank(), title: picked.name + ' · ' + row.name, topic: row.name,
        where: business()?.label || state.location,
        date: picked.planFrom < calendar.today ? calendar.today : picked.planFrom, index: -1 }
      return editor()
    }
    if (action === 'reload') { calendarError = false; return redraw() }
    if (action === 'retry') reports.delete(picked.id)
    else if (action === 'holiday') picked = calendar.events.find(item => item.date === key)
    else {
      const { start, next } = bounds()
      if (action === 'prev') {
        const last = new Date(start + 'T12:00Z')
        last.setUTCDate(last.getUTCDate() - 1)
        anchor = iso(last)
      } else if (action === 'next') anchor = next
      else if (action === 'today') anchor = calendar.today
      else period = action
      if (anchor < calendar.today) anchor = calendar.today
      picked = null
    }
    redraw()
    if (action === 'holiday') jump('#tp-holiday')
  })
  return { html, region, weather }
})()
