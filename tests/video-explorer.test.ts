import { library } from '../lib/trends/videoLibrary'
import { libraryVideos, videoLink } from '../lib/trends/videoList'
import { entries } from '../lib/trends/uploads'
import assert from 'node:assert/strict'
import test from 'node:test'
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
      assert.match(params.get('q')!,/^Macarons recipe\|tutorial /)
      assert.equal(params.get('videoCategoryId'),'26')
      assert.equal(params.get('maxResults'),'50')
      return {items:[...ids,ids[0],'bad'].map(videoId=>({id:{videoId}}))}
    }
    assert.equal(params.get('id'),ids.join(','))
    return {items:[...ids].reverse().map(id=>({id,snippet:{title:'Macarons',description:'How we bake them',categoryId:'26',channelTitle:'Bakery',
      publishedAt:id===ids[2]?'2020-01-01':now.toISOString()},statistics:{viewCount:'0',likeCount:'unknown'}}))}
  },now)
  assert.deepEqual(result.videos.map(v=>v.id),ids.slice(0,2))
  assert.equal(result.videos[0].views,'0')
  assert.equal(result.videos[0].likes,null)
  assert.equal(result.leftOut,0)
})

// Two calls, however many videos come back.
async function searchFor(order:string,rows:{title:string;views?:string;hoursAgo?:number}[]) {
  const ids=rows.map((_,i)=>String(i).padStart(11,'v')), calls:string[]=[]
  const result=await findVideos(parse('order='+order)!,async endpoint=>{
    calls.push(endpoint)
    return endpoint==='search'?{items:ids.map(videoId=>({id:{videoId}}))}:{items:rows.map(({title,views,hoursAgo=1},i)=>({
      id:ids[i],snippet:{title,description:'',categoryId:'26',channelTitle:'Sample',publishedAt:new Date(now.getTime()-hoursAgo*3600000).toISOString()},
      statistics:{viewCount:views},contentDetails:{duration:'PT5M'}}))}
  },now)
  assert.deepEqual(calls,['search','videos'])
  return result
}

test('most viewed and newest follow the numbers shown, with unknown counts last',async()=>{
  const rows=[{title:'Bread recipe',views:'90',hoursAgo:3},{title:'Cake recipe',hoursAgo:1},{title:'Pie recipe',views:'1200',hoursAgo:5},{title:'Scone recipe',views:'0',hoursAgo:2}]
  const titles=async(order:string)=>(await searchFor(order,rows)).videos.map(v=>v.title.split(' ')[0])
  assert.deepEqual(await titles('viewCount'),['Pie','Bread','Scone','Cake'])
  assert.deepEqual(await titles('date'),['Cake','Scone','Bread','Pie'])
  assert.deepEqual(await titles('relevance'),['Bread','Cake','Pie','Scone'])
  assert.equal(parse()!.order,'relevance')
})

test('off-topic videos are left out and counted, and never made up for',async()=>{
  const {videos,leftOut}=await searchFor('viewCount',[{title:'Groom destroys wedding cake',views:'9000000'},{title:'Wedding cake tutorial',views:'40'},{title:'Exterminator visits a bakery',views:'800000'}])
  assert.deepEqual(videos.map(v=>v.title),['Wedding cake tutorial'])
  assert.equal(leftOut,2)
  const many=await searchFor('relevance',Array.from({length:50},(_,i)=>({title:`Bread recipe ${i}`})))
  assert.equal(many.videos.length,24)
  assert.equal(many.leftOut,0)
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

test('the library mixes products, filters by either choice and links only to YouTube',()=>{
  const list=(changes:Partial<Parameters<typeof libraryVideos>[1]>={})=>libraryVideos(library,{category:'',topic:'',order:'mix',mix:0,...changes})
  const all=list()
  assert.equal(all.length,library.flatMap(g=>g.ids).length)
  // Every product appears once before any appears twice.
  assert.equal(new Set(all.slice(0,library.length).map(v=>v.title)).size,library.length)
  assert.notEqual(list({mix:5})[0].title,all[0].title)
  assert.ok(list({category:'Bread'}).every(v=>v.category==='Bread'))
  assert.deepEqual([...new Set(list({topic:'Macarons'}).map(v=>v.title))],['Macarons'])
  assert.deepEqual(list({order:'az'}).map(v=>v.title),list({order:'az'}).map(v=>v.title).sort((a,b)=>a.localeCompare(b)))
  assert.deepEqual(libraryVideos([{...library[0],ids:['bad"id','aaaaaaaaaaa']}] as never,{category:'',topic:'',order:'mix',mix:0}).map(v=>videoLink(v.id)),['https://www.youtube.com/watch?v=aaaaaaaaaaa'])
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
