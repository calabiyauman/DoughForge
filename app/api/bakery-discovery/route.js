export const dynamic='force-dynamic'
export async function GET(){
const seen=new Map(),sources=['baking','bread','dessert','cookies','cake']
let loaded=0
await Promise.all(sources.map(async topic=>{
 try{
 const r=await fetch('https://mastodon.social/api/v1/timelines/tag/'+topic+'?limit=40',{signal:AbortSignal.timeout(5000),headers:{'User-Agent':'DoughForgeBakeryTrends/1.0 (https://www.doughforge.com/)'},next:{revalidate:7200}})
 if(!r.ok)return
 const feed=await r.json()
 if(!Array.isArray(feed))return
 loaded++
 for(const item of feed)if(!item.sensitive&&!item.spoiler_text&&!item.reblog&&item.visibility==='public'&&Date.parse(item.created_at)>Date.now()-7*86400000)seen.set(item.id,item)
 }catch{}
}))
const tags=new Map()
for(const post of seen.values())for(const entry of post.tags){
 const tag=entry.name.toLowerCase()
 if(/policy|refusal|posting|stodon|iverse|sky$|challenge|consent|browser|privacy|tracking/.test(tag)||!/^[a-z0-9]{3,36}$/.test(tag)||sources.includes(tag)||!/(bread|cake|cookie|chocolate|ginger|cinnamon|cheese|dessert|pastry|pastries|dough|biscuit|sugar|apple|berry|pie$|pudding|brownie|muffin|tart$|croissant|vanilla|hazelnut|pistachio|caramel|almond|brioche|macaron|donut|rolls$|bagel|glutenfree|focaccia|veganbak|shortbread|buns$|truffle|fruitcake)/.test(tag))continue
 tags.set(tag,(tags.get(tag)||0)+1)
}
return Response.json({loaded,total:seen.size,asOf:new Date().toISOString(),tags:[...tags].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,24)},{headers:{'Cache-Control':loaded?'public, s-maxage=7200':'no-store'}})
}