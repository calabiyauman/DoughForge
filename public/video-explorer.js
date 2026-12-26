// The studio owns persistence and the campaign editor. Keep provider metrics transient.
const videoExplorer = (() => {
  const references = [
    ['Cinnamon rolls','zZA8RF1a82I'], ['Sourdough','VuIT0RJDdZ8'],
    ['Chocolate chip cookies','PFJAuAWxuvI'], ['Iced latte','DCG6SngV9yI'],
    ['Cheesecake','YXB2tCYOHJg'], ['Brownies','8bi1MaUuzcQ'], ['Cake decorating','pdNWbmZIq24']
  ].map(([title,id]) => ({title,id}))
  let response, busy = false, rows = []
  const filters = { category:'', topic:'', country:'US', days:'7', order:'viewCount' }
  const source = row => 'https://www.youtube.com/watch?v=' + row.id
  const link = (url,label) => '<a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+label+' ↗</a>'
  const pairs = list => Object.fromEntries(list.map(item => [item,item]))

  async function search() {
    if (busy) return
    busy = true
    paintRadar()
    try {
      const r = await fetch('/api/trends/videos?' + new URLSearchParams(filters), {signal:AbortSignal.timeout(12000)})
      if (!r.ok) throw Error()
      const data = await r.json()
      if (!data.options || !Array.isArray(data.videos)) throw Error()
      response = data
    } catch {
      response = {status:'unavailable', options:response?.options}
    } finally {
      busy = false
      paintRadar()
    }
  }

  function controls(opts,offline) {
    if (!opts) return ''
    function select(key,label,choices,disabled=false) {
      return '<label>'+label+'<select data-video-filter="'+key+'"'+(disabled?' disabled':'')+'>'+
        Object.entries(choices).map(([v,name])=>'<option value="'+esc(v)+'"'+(filters[key]===v?' selected':'')+'>'+esc(name)+'</option>').join('')+'</select></label>'
    }
    const topics = opts.topics.filter(t=>!filters.category || t.category===filters.category)
    return '<div class="video-controls">'+
      select('category','Category',{'':'All categories',...pairs(opts.topics.map(t=>t.category))})+
      select('topic','Topic',{'':'All topics',...pairs(topics.map(t=>t.name))})+
      select('country','Available in',opts.countries,offline)+
      select('days','Published',Object.fromEntries(opts.days.map(d=>[d,d===1?'Last 24 hours':'Last '+d+' days'])),offline)+
      select('order','Sort by',opts.orders,offline)+'</div>'
  }

  function card(row,i) {
    const url = source(row)
    const saved = state.ideas.some(x=>x.url===url)
    const metrics = ['views','likes','comments'].filter(k=>row[k]!=null)
      .map(k=>Number(row[k]).toLocaleString()+' '+k).join(' · ')
    return '<article>'+link(url,'<img loading="lazy" referrerpolicy="no-referrer" alt="" src="https://i.ytimg.com/vi/'+esc(row.id)+'/mqdefault.jpg">'+esc(row.title))+
      (row.published?'<small>'+esc(row.channel)+' · '+new Date(row.published).toLocaleDateString()+'</small>':'')+
      (metrics?'<small>'+esc(metrics)+'</small>':'')+
      '<a href="/recipe-lab?video='+esc(row.id)+'&amp;topic='+encodeURIComponent(response.status==='ok'?filters.topic||filters.category||row.title:row.title)+'">Develop recipe →</a>'+
      '<div><button type="button" data-video-save="'+i+'" '+(saved?'disabled>Saved':'>Save idea')+'</button>'+
      '<button type="button" data-video-plan="'+i+'">Plan campaign</button></div></article>'
  }

  function html() {
    const header = '<section class="video-explorer"><small>YouTube · Bakery research</small><h2>Find your next special</h2>'
    if (!response && !busy) queueMicrotask(search)
    if (busy || !response) return header+'<p role="status">Looking for bakery videos…</p></section>'
    const {status,options,checkedAt,query} = response
    const live = status==='ok'
    const dirty = live && Object.keys(filters).some(k=>String(query[k])!==filters[k])
    rows = dirty ? [] : live ? response.videos : references.filter(r=>
      (!filters.topic || r.title===filters.topic) && (!filters.category || options?.topics.some(t=>t.category===filters.category && t.name===r.title)))
    const prompt = filters.topic || (filters.category ? 'bakery '+filters.category : 'bakery baking')
    const note = live ? 'Country means playback availability. Views are lifetime totals worldwide. These results do not measure local demand.' :
      (status==='limited'?'Search limit reached. Try again in an hour.':status==='unconfigured'?'Live YouTube search is not connected.':'YouTube search is temporarily unavailable.')+
      ' Reference videos only. Category and topic apply to these examples.'
    return header+'<p>'+note+'</p>'+controls(options,!live)+
      '<div class="video-links"><button class="primary" data-video-search>'+ (live?'Search videos':'Retry connection')+'</button>'+
      link('https://www.youtube.com/results?search_query='+encodeURIComponent(prompt),'Search YouTube')+
      link('https://ads.tiktok.com/business/creativecenter/','TikTok Creative Center')+'</div>'+
      '<p role="status">'+(dirty?'Search to apply your filters.':live?rows.length+' YouTube results · Up to 24 per search · Checked '+new Date(checkedAt).toLocaleString():'Reference videos · '+rows.length)+'</p>'+
      (!dirty && !rows.length?'<p>No matches. Try a broader topic or search YouTube directly.</p>':'')+
      '<div class="video-grid">'+rows.map(card).join('')+'</div></section>'
  }

  document.addEventListener('change',e=>{
    const key = e.target.dataset.videoFilter
    if (!Object.hasOwn(filters,key)) return
    filters[key] = e.target.value
    if (key==='category') filters.topic=''
    paintRadar()
    document.querySelector('[data-video-filter="'+key+'"]')?.focus()
  })
  document.addEventListener('click',e=>{
    const button = e.target.closest('.video-explorer button')
    if (!button) return
    const {videoSearch,videoSave,videoPlan} = button.dataset
    if (videoSearch!==undefined) return search()
    const row = rows[videoSave ?? videoPlan]
    if (!row) return
    const topic = response.status==='ok' ? filters.topic || filters.category || 'Bakery special' : row.title
    if (videoPlan!==undefined) return beginPlan(topic,topic)
    if (state.ideas.some(x=>x.url===source(row))) return
    let name = topic, n = 1
    while (state.ideas.some(x=>x.name.toLowerCase()===name.toLowerCase())) name=topic+' '+(++n)
    state.ideas.unshift({name,topic,url:source(row),notes:'YouTube inspiration',date:date()})
    save()
  })
  return {html}
})()
