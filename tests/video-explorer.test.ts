import { library } from '../lib/trends/videoLibrary'
import { entries } from '../lib/trends/uploads'
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { findVideos, options, parseVideoQuery, videoSearch } from '../lib/trends/videos'
import { GET } from '../app/api/trends/videos/route'

const parse = (s='')=>parseVideoQuery(new URLSearchParams(s))
const now = new Date('2026-12-26T16:00:00Z')

test('reject ambiguous or inconsistent filters before any service request', async()=>{
  for (const q of ['days=0','country=PA','country=US&country=CA','topic=unknown','key=foo','order=__proto__','category=Bread&topic=Brownies']) {
    assert.equal(parse(q),null)
    assert.equal((await GET(new Request('https://example.org/?'+q))).status,400)
  }
})

test('no key returns reference controls without invented results',async()=>{
  const before = process.env.YOUTUBE_API_KEY
  try {
    delete process.env.YOUTUBE_API_KEY
    const result = await GET(new Request('https://example.org/'))
    assert.equal(result.headers.get('cache-control'),'no-store')
    const data = await result.json()
    assert.equal(data.status,'unconfigured')
    assert.deepEqual(data.videos,[])
    assert.deepEqual(data.options,options)
  } finally {
    if (before===undefined) delete process.env.YOUTUBE_API_KEY
    else process.env.YOUTUBE_API_KEY=before
  }
})

test('YouTube search bounds, order, unavailable counts and stale records',async()=>{
  const query = parse('category=Cookies&topic=Macarons&country=CA&days=3&order=date')!
  const ids = ['aaaaaaaaaaa','bbbbbbbbbbb','ccccccccccc']
  const result = await findVideos(query,async(endpoint,params)=>{
    if(endpoint==='search'){
      assert.equal(params.get('regionCode'),'CA')
      assert.equal(params.get('publishedAfter'),'2026-12-23T16:00:00.000Z')
      assert.equal(params.get('order'),'date')
      assert.equal(params.get('q'),'Macarons')
      return {items:[...ids,ids[0],'bad'].map(videoId=>({id:{videoId}}))}
    }
    assert.equal(params.get('id'),ids.join(','))
    return {items:[...ids].reverse().map(id=>({id,snippet:{title:'Example',channelTitle:'Bakery',
      publishedAt:id===ids[2]?'2020-01-01':now.toISOString()},statistics:{viewCount:'0',likeCount:'unknown'}}))}
  },now)
  assert.deepEqual(result.videos.map(v=>v.id),ids.slice(0,2))
  assert.equal(result.videos[0].views,'0')
  assert.equal(result.videos[0].likes,null)
})

test('coalesce requests, bound misses, expire cache and recover after failures',async()=>{
  let time=now.getTime(), calls=0
  const search=videoSearch(async()=>{calls++;if(calls===1)throw Error('private');return {items:[]}},()=>time)
  assert.equal((await search(parse()!)).status,'unavailable')
  await Promise.all([search(parse()!),search(parse()!)])
  assert.equal(calls,2)
  for(const t of options.topics) await search(parse('topic='+encodeURIComponent(t.name))!)
  assert.equal(calls,12)
  assert.equal((await search(parse('country=GB')!)).status,'limited')
  assert.equal((await search(parse()!)).status,'ok')
  time+=3600001
  assert.equal((await search(parse()!)).status,'ok')
  assert.equal(calls,13)
})

test('studio filters examples, saves a single source and starts a draft',async()=>{
  const handlers:Record<string,Function>={}
  const state={ideas:[] as {url:string}[]}
  let plan='', saved=0
  const ui=runInNewContext(readFileSync('public/video-explorer.js','utf8')+'\nvideoExplorer',{
    document:{addEventListener:(key:string,f:Function)=>{handlers[key]=f},querySelector:()=>null},
    state,save:()=>saved++,date:()=>'',beginPlan:(title:string)=>{plan=title},
    esc:String,paintRadar:()=>{},queueMicrotask,URLSearchParams,AbortSignal,
    fetch:async()=>({ok:true,json:async()=>({options,library,status:'unconfigured',videos:[]})})
  })
  ui.html()
  await new Promise(resolve=>setImmediate(resolve))
  assert.match(ui.html(),/Reference videos/)
  handlers.change({target:{dataset:{videoFilter:'category'},value:'Bread'}})
  assert.match(ui.html(),/Sourdough/)
  assert.doesNotMatch(ui.html(),/Brownies/)
  const click=(dataset:object)=>handlers.click({target:{closest:()=>({dataset})}})
  click({videoSave:'0'})
  click({videoSave:'0'})
  assert.equal(saved,1)
  assert.equal(state.ideas[0].url,'https://www.youtube.com/watch?v=VuIT0RJDdZ8')
  click({videoPlan:'0'})
  assert.equal(plan,'Small sourdough boules')
})

test('every topic offers distinct original sources and a specific kitchen test',()=>{
  const ids=library.flatMap(g=>g.ids)
  assert.equal(new Set(ids).size,ids.length)
  assert.ok(ids.length>=85)
  assert.ok(library.every(g=>g.ids.length>=2&&g.ids.every(id=>/^[\w-]{11}$/.test(id))))
  assert.equal(new Set(library.map(g=>g.trial)).size,40)
  for(const group of library)assert.ok(parse('topic='+encodeURIComponent(group.name)))
})

test('channel parsing drops malformed and future entries and never invents views',()=>{
  const feed='<feed><entry><yt:videoId>abcdefghijk</yt:videoId><published>2026-12-25T00:00:00Z</published><title>Bread &amp; rolls</title></entry></feed>'
  const videos=entries(feed,'Sample',now.getTime())
  assert.deepEqual(videos,[{title:'Bread & rolls',channel:'Sample',published:'2026-12-25T00:00:00Z',id:'abcdefghijk'}])
  assert.deepEqual(entries(feed.replace('2026','2099'),'Sample',now.getTime()),[])
  assert.deepEqual(entries(feed.replace('abcdefghijk','bad'),'Sample'),[])
  assert.deepEqual(entries('<html>Unavailable</html>','Sample'),[])
})

test('library never calls YouTube or discloses a configured key',async()=>{
  const key=process.env.YOUTUBE_API_KEY, original=globalThis.fetch
  let calls=0
  try {
    globalThis.fetch=async()=>{calls++;throw Error('unexpected upstream')}
    for(const configured of [false,true]){
      process.env.YOUTUBE_API_KEY=configured?'test-only-placeholder':' '
      const response=await GET(new Request('https://example.org/?library=1'))
      const data=await response.json()
      assert.equal(data.status,configured?'ready':'unconfigured')
      assert.doesNotMatch(JSON.stringify(data),/test-only-placeholder/)
      assert.equal(data.library.length,40)
      assert.deepEqual(data.videos,[])
    }
    for(const query of ['library=1&days=7','library=1&library=1','library=0']){
      assert.equal((await GET(new Request('https://example.org/?'+query))).status,400)
    }
    assert.equal(calls,0)
  }finally{
    globalThis.fetch=original
    if(key===undefined)delete process.env.YOUTUBE_API_KEY
    else process.env.YOUTUBE_API_KEY=key
  }
})

test('live search is explicit and hides stale cards after a filter change',async()=>{
  const handlers:Record<string,Function>={},requests:string[]=[]
  const ui=runInNewContext(readFileSync('public/video-explorer.js','utf8')+'\nvideoExplorer',{
    document:{addEventListener:(k:string,f:Function)=>{handlers[k]=f},querySelector:()=>null},
    state:{ideas:[]},esc:String,paintRadar:()=>{},queueMicrotask,URLSearchParams,AbortSignal,
    fetch:async(url:string)=>{
      requests.push(url)
      const query=Object.fromEntries(new URL(url,'https://example.org').searchParams)
      return {ok:true,json:async()=>query.library?{status:'ready',library,options,videos:[]}:
        {status:'ok',library,options,query,checkedAt:now.toISOString(),videos:[{id:'aaaaaaaaaaa',title:'Live match',published:now.toISOString(),channel:'Test'}]}}
    }
  })
  ui.html()
  await new Promise(resolve=>setImmediate(resolve))
  const click=(dataset:object)=>handlers.click({target:{closest:()=>({dataset})}})
  const filter=(videoFilter:string,value:string)=>handlers.change({target:{dataset:{videoFilter},value}})
  click({videoMode:'live'})
  filter('country','CA')
  filter('category','Cookies')
  filter('topic','Macarons')
  filter('days','3')
  filter('order','date')
  assert.doesNotMatch(ui.html(),/Invalid Date|Live match/)
  assert.deepEqual(requests,['/api/trends/videos?library=1'])
  await click({videoSearch:''})
  assert.match(requests[1],/category=Cookies&topic=Macarons&country=CA&days=3&order=date/)
  assert.match(ui.html(),/Live match/)
  filter('country','US')
  assert.doesNotMatch(ui.html(),/Live match/)
  assert.equal(requests.length,2)
})
