const videoExplorer = (() => {
  let response, busy=false, rows=[], mode='library', recent, fetching=false, limit=12
  let keyword='', creator='', windowDays=90, order='mix', offset=0
  const filters={category:'',topic:'',country:'US',days:'7',order:'viewCount'}
  const source=row=>'https://www.youtube.com/watch?v='+row.id
  const link=(url,label)=>'<a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+label+' ↗</a>'
  const pairs=list=>Object.fromEntries(list.map(item=>[item,item]))
  const recipe=row=>'/recipe-lab?video='+row.id+'&amp;topic='+encodeURIComponent(row.title)
  const titleOf=row=>row.idea||row.title.slice(0,85)
  const button=(data,label,selected=false)=>'<button type="button" '+data+(selected?' class="active" aria-pressed="true"':'')+'>'+label+'</button>'

  async function search(){
    if(busy)return
    busy=true
    paintRadar()
    try{
      const params=mode==='live'?new URLSearchParams(filters):'library=1'
      const r=await fetch('/api/trends/videos?'+params,{signal:AbortSignal.timeout(12000)})
      if(!r.ok)throw Error()
      const data=await r.json()
      if(!data.options||!Array.isArray(data.videos)||!Array.isArray(data.library))throw Error()
      response=data
    }catch{response={...response,status:'unavailable'}}
    finally{busy=false;paintRadar()}
  }
  async function uploads(){
    if(fetching)return
    fetching=true
    paintRadar()
    try{
      const r=await fetch('/api/trends/videos/recent',{signal:AbortSignal.timeout(9000)})
      const data=await r.json()
      if(!r.ok||!Array.isArray(data.videos))throw Error()
      recent=data
    }catch{recent={videos:[]}}
    finally{fetching=false;paintRadar()}
  }
  function select(key,label,values,value){
    return '<label>'+label+'<select data-video-filter="'+key+'">'+Object.entries(values).map(([v,name])=>
      '<option value="'+esc(v)+'"'+(String(value)===v?' selected':'')+'>'+esc(name)+'</option>').join('')+'</select></label>'
  }
  function controls(opts){
    const days=Object.fromEntries(opts.days.map(d=>[d,d===1?'Last 24 hours':'Last '+d+' days']))
    const topics=opts.topics.filter(t=>!filters.category||t.category===filters.category)
    const text='<label>Find videos<input data-video-keyword value="'+esc(keyword)+'" placeholder="Search by word" type="search"></label>'
    const common=select('category','Category',{'':'All categories',...pairs(opts.topics.map(t=>t.category))},filters.category)+
      select('topic','Topic',{'':'All topics',...pairs(topics.map(t=>t.name))},filters.topic)
    const content=mode==='recent'?text+select('creator','Channel',{'':'All channels',...pairs((recent?.videos||[]).map(r=>r.channel))},creator)+
      select('window','Published',days,windowDays):mode==='library'?text+common+
      select('sort','Order',{mix:'Variety first',az:'A to Z',saved:'Saved only'},order):
      common+select('country','Available in',opts.countries,filters.country)+
      select('days','Published',days,filters.days)+select('order','Sort by',opts.orders,filters.order)
    return '<div class="video-controls">'+content+'</div>'
  }
  const saved=row=>state.ideas.find(x=>x.url===source(row))
  function card(row,i){
    const metrics=['views','likes','comments'].filter(k=>row[k]!=null)
      .map(k=>Number(row[k]).toLocaleString()+' '+k).join(' · ')
    const sub=row.published?esc(row.channel)+' · '+new Date(row.published).toLocaleDateString():
      esc(row.category)+' · '+row.ids.length+' videos'
    return '<article><small>'+sub+'</small>'+link(source(row),'<img loading="lazy" referrerpolicy="no-referrer" alt="" src="https://i.ytimg.com/vi/'+esc(row.id)+'/mqdefault.jpg">'+esc(row.title)+(row.ids?' · '+(row.index+1)+'/'+row.ids.length:''))+
      (metrics?'<small>'+esc(metrics)+'</small>':'')+
      (row.trial?'<strong>'+esc(row.idea)+'</strong><p>'+esc(row.trial)+'</p>'+
        button('data-video-test="'+i+'"','Compare & test'):'')+
      '<a href="'+recipe(row)+'">Develop recipe →</a><div>'+
      button('data-video-save="'+i+'" '+(saved(row)?'disabled':''),saved(row)?'Saved':'Save idea')+
      button('data-video-plan="'+i+'"','Plan campaign')+'</div></article>'
  }
  function filtered(){
    const term=keyword.trim().toLowerCase()
    const matches=r=>[r.title,r.channel,r.idea,r.trial,r.category].join(' ').toLowerCase().includes(term)
    if(mode==='recent')return (recent?.videos||[]).filter(r=>matches(r)&&(!creator||creator===r.channel)&&
      Date.parse(r.published)>=Date.now()-windowDays*86400000)
    if(mode==='live')return response.videos
    const groups=response.library.filter(g=>(!filters.topic||g.name===filters.topic)&&(!filters.category||filters.category===g.category))
    const list=groups.flatMap((g,k)=>g.ids.map((id,index)=>({...g,id,index,k,title:g.name}))).filter(matches)
    if(order==='saved')return list.filter(saved)
    if(order==='az')return list.sort((a,b)=>a.title.localeCompare(b.title))
    return list.sort((a,b)=>a.index-b.index||((a.k+offset)%groups.length)-((b.k+offset)%groups.length))
  }
  function html(){
    const header='<section class="video-explorer"><small>YouTube · Bakery research</small><h2>Find your next special</h2>'
    if(!response&&!busy)queueMicrotask(search)
    if(!response||busy)return header+'<p role="status">Loading bakery videos…</p></section>'
    if(!response.library)return header+'<p>Video library unavailable.</p>'+button('data-video-search','Retry')+'</section>'
    const tabs='<div class="video-links">'+[['library','Baking library'],['recent','Recent uploads'],['live','YouTube search']]
      .map(([key,label])=>button('data-video-mode="'+key+'"',label,key===mode)).join('')+'</div>'
    const prompt=filters.topic||(filters.category?'bakery '+filters.category:'bakery baking')
    const links='<div class="video-links">'+link('https://www.youtube.com/results?search_query='+encodeURIComponent(prompt),'Search YouTube')+
      link('https://ads.tiktok.com/business/creativecenter/','TikTok Creative Center')+'</div></section>'
    if(mode==='live'&&!['ok','ready'].includes(response.status))return header+tabs+'<p>'+
      (response.status==='limited'?'Search limit reached. Try again in an hour.':response.status==='unconfigured'?'Live search needs a YouTube API key.':'Live search is temporarily unavailable.')+
      '</p>'+button('data-video-search','Retry connection')+links
    if(mode==='recent'&&fetching)return header+tabs+'<p role="status">Checking baking channels…</p></section>'
    if(mode==='recent'&&!recent?.videos.length)return header+tabs+'<p>No channel feeds returned videos. The baking library is still available.</p>'+button('data-video-retry','Check again')+links
    const dirty=mode==='live'&&(response.status==='ready'||Object.keys(filters).some(k=>String(response.query[k])!==filters[k]))
    rows=dirty?[]:filtered()
    const caption=mode==='library'?'Reference videos · Curated tutorials with DoughForge test ideas. These are not trend rankings.':
      mode==='recent'?'Newest first · '+recent.available+' of '+recent.total+' channel feeds returned uploads. These are publication dates, not growth rankings.':
      'Country filters playback availability. Views are worldwide totals.'+(dirty?'':' Checked '+new Date(response.checkedAt).toLocaleString())
    const action=mode==='live'?button('data-video-search','Search videos'):mode==='library'&&order==='mix'?button('data-video-mix','Show a different mix'):''
    return header+tabs+'<p>'+caption+'</p>'+controls(response.options)+
      '<div data-video-results><div class="video-links"><strong role="status">'+(dirty?'Choose filters and press Search videos':rows.length+' videos')+'</strong>'+action+
      button('data-video-clear','Clear filters')+'</div>'+
      (!dirty&&!rows.length?'<p>No matches. Try another topic or clear the filters.</p>':'')+
      '<div class="video-grid">'+rows.slice(0,limit).map(card).join('')+'</div>'+
      (rows.length>limit?button('data-video-more','Show '+Math.min(12,rows.length-limit)+' more'):'')+'</div>'+links
  }

function compare(row){
    const record=saved(row)
    const data=record?.experiment||{}
    const numeric=(key,label,step='0.01')=>'<label>'+label+'<input name="'+key+'" type="number" min="'+(step==='1'?'1':'0')+'" step="'+step+'" value="'+esc(data[key]||'')+'"></label>'
    const batch=k=>'<fieldset><legend>Batch '+k+'</legend><label>What changed?<input name="change'+k+'" maxlength="120" value="'+esc(data['change'+k]||'')+'"></label>'+
      '<div class="two">'+numeric('cost'+k,'Full batch cost ($)')+numeric('yield'+k,'Sellable units','1')+'</div><output id="result'+k+'"></output></fieldset>'
    modal(title(esc(row.idea))+'<p>'+esc(row.trial)+'</p><div class="study-videos">'+row.ids.map((id,i)=>
      link(source({id}),'<img src="https://i.ytimg.com/vi/'+id+'/mqdefault.jpg" alt="">Video '+(i+1))).join('')+
      '</div><p>Include labor and packaging. Leave unknowns blank. Contribution assumes all units sell.</p>'+
      numeric('price','Selling price per unit ($)')+batch('A')+batch('B')+
      '<p data-comparison role="status"></p><label>Tasting and production notes<textarea maxlength="700" name="notes">'+esc(data.notes||'')+'</textarea></label>'+
      '<label>Which batch would you repeat?<select name="pick">'+['Undecided','A','B'].map(k=>'<option'+(data.pick===k?' selected':'')+'>'+k+'</option>').join('')+'</select></label>'+
      '<div class="foot"><button class="primary">Save test to Watchlist</button></div>',values=>{
        const summary='Batch choice · '+values.pick+'\n'+dlg.querySelector('[data-comparison]').textContent+'\n'+values.notes
        const entry=record||add(row)
        entry.originalNotes??=entry.notes
        entry.experiment=values
        entry.notes=(entry.originalNotes??entry.notes)+'\n'+summary
        entry.study={name:row.title,idea:row.idea,ids:row.ids,trial:row.trial}
        dlg.close()
        save()
      })
    const form=dlg.querySelector('form')
    function update(){
      const data=new FormData(form)
      const get=k=>data.get(k)===''?NaN:Number(data.get(k))
      const price=get('price')
      const costs=['A','B'].map(k=>{
        const cost=get('cost'+k),units=get('yield'+k)
        const each=cost>=0&&Number.isInteger(units)&&units>0?cost/units:NaN
        form.querySelector('#result'+k).textContent=Number.isFinite(each)?'$'+each.toFixed(2)+' per unit'+
          (price>=0?' · $'+(price*units-cost).toFixed(2)+' batch contribution':''):'Enter cost and yield to compare.'
        return each
      })
      const gap=costs[0]-costs[1]
      form.querySelector('[data-comparison]').textContent=!Number.isFinite(gap)?'':Math.abs(gap)<0.005?'Unit costs are equal to the nearest cent.':
        'Batch '+(gap<0?'A':'B')+' saves $'+Math.abs(gap).toFixed(2)+' per unit.'
    }
    form.oninput=update
    update()
  }
  function add(row){
    const base=titleOf(row)
    let name=base,n=1
    while(state.ideas.some(x=>x.name.toLowerCase()===name.toLowerCase()))name=base+' '+(++n)
    const entry={name,topic:row.title.slice(0,90),url:source(row),notes:row.trial||'YouTube inspiration',date:date()}
    state.ideas.unshift(entry)
    return entry
  }
  function reopen(i){
    const item=state.ideas[i]
    const group=item.study
    if(group&&group.ids.every(id=>/^[a-zA-Z0-9_-]{11}$/.test(id)))compare({...group,title:group.name,id:group.ids.find(id=>source({id})===item.url)})
  }
  document.addEventListener('input',e=>{
    if(e.target.dataset.videoKeyword===undefined)return
    keyword=e.target.value
    if(e.isComposing)return
    // Keep the search field mounted so mobile keyboards and selection survive.
    limit=12
    const results=document.querySelector('[data-video-results]')
    if(!results)return
    const next=document.createElement('template')
    next.innerHTML=html()
    const replacement=next.content.querySelector('[data-video-results]')
    if(replacement)results.replaceChildren(...replacement.childNodes)
  })
  document.addEventListener('change',e=>{
    const key=e.target.dataset.videoFilter
    const value=e.target.value
    if(key==='creator')creator=value
    else if(key==='window')windowDays=Number(value)
    else if(key==='sort')order=value
    else if(Object.hasOwn(filters,key))filters[key]=value
    else return
    if(key==='category')filters.topic=''
    limit=12
    paintRadar()
    document.querySelector('[data-video-filter="'+key+'"]')?.focus()
  })
  document.addEventListener('click',e=>{
    const button=e.target.closest('.video-explorer button')
    if(!button)return
    const d=button.dataset
    if(d.videoSearch!==undefined)return search()
    if(d.videoRetry!==undefined)return uploads()
    if(d.videoMode){
      mode=d.videoMode;limit=12;keyword=''
      if(mode==='recent'&&!recent)return uploads()
    }else if(d.videoMore!==undefined)limit+=12
    else if(d.videoMix!==undefined){offset+=11;limit=12}
    else if(d.videoClear!==undefined){
      Object.assign(filters,{category:'',topic:'',country:'US',days:'7',order:'viewCount'})
      keyword='';order='mix';creator='';windowDays=90;limit=12;offset=0
    }else{
      const row=rows[d.videoSave??d.videoPlan??d.videoTest]
      if(!row)return
      if(d.videoTest!==undefined)return compare(row)
      if(d.videoPlan!==undefined)return beginPlan(titleOf(row),row.title.slice(0,90))
      if(!saved(row)){add(row);save()}
      return
    }
    paintRadar()
  })
  return {html,reopen,hasStudy:entry=>entry.experiment&&Array.isArray(entry.study?.ids)&&entry.study.ids.every(id=>/^[a-zA-Z0-9_-]{11}$/.test(id))&&entry.study.ids.some(id=>source({id})===entry.url)}
})()
