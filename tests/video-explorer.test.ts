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
    fetch:async()=>({ok:true,json:async()=>({options,status:'unconfigured',videos:[]})})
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
  assert.equal(plan,'Sourdough')
})
