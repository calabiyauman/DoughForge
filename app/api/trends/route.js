export const dynamic='force-dynamic'
const topics=[
['Cinnamon rolls','Cinnamon_roll','cinnamonrolls','Pastries'],
['Sourdough','Sourdough','sourdough','Bread'],
['Croissants','Croissant','croissant','Pastries'],
['Chocolate chip cookies','Chocolate_chip_cookie','chocolatechipcookies','Cookies'],
['Cheesecake','Cheesecake','cheesecake','Cakes'],
['Cupcakes','Cupcake','cupcakes','Cakes'],
['Bagels','Bagel','bagels','Bread'],
['Macarons','Macaron','macarons','Cookies'],
['Tiramisu','Tiramisu','tiramisu','Desserts'],
['Carrot cake','Carrot_cake','carrotcake','Cakes'],
['Brownies','Chocolate_brownie','brownies','Desserts'],
['Gingerbread','Gingerbread','gingerbread','Cookies']]
const day=n=>new Date(Date.now()-86400000*n).toISOString().slice(0,10)
const stamp=n=>day(n).replaceAll('-','')
async function json(url){
 const r=await fetch(url,{headers:{'User-Agent':'DoughForgeBakeryTrends/1.0 (https://www.doughforge.com/)',Accept:'application/json'},signal:AbortSignal.timeout(4200),next:{revalidate:14400}})
 if(!r.ok)throw Error(String(r.status))
 return r.json()
}
async function measure([name,article,tag,category]){
 const [views,social]=await Promise.all([
 json('https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/'+article+'/daily/'+stamp(30)+'/'+stamp(2)).then(r=>{const m=new Map(r.items.map(x=>[x.timestamp.slice(0,8),x.views]));let a=Array.from({length:28},(_,i)=>m.get(stamp(29-i)));return a.every(Number.isFinite)?a:null}).catch(()=>null),
 json('https://mastodon.social/api/v1/tags/'+tag).then(r=>{const m=new Map(r.history.map(x=>[new Date(Number(x.day)*1000).toISOString().slice(0,10),+x.uses]));let a=Array.from({length:6},(_,i)=>m.get(day(6-i)));return a.every(Number.isFinite)?a:null}).catch(()=>null)])
 return {name,article,tag,category,views,social}
}
export async function GET(){
 let rows=await Promise.all(topics.map(measure))
 return Response.json({rows,asOf:new Date().toISOString(),viewsEnd:day(2),socialEnd:day(1)},{headers:{'Cache-Control':rows.some(r=>r.views||r.social)?'public, s-maxage=14400, stale-while-revalidate=3600':'no-store'}})
}