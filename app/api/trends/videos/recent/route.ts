import { channels, entries } from '@/lib/trends/uploads'

export const dynamic='force-dynamic'
export async function GET() {
  const results=await Promise.all(channels.map(async ([id,channel])=>{
    try {
      const response=await fetch('https://www.youtube.com/feeds/videos.xml?channel_id='+id,{
        signal:AbortSignal.timeout(4500),redirect:'error',next:{revalidate:3600}
      })
      if(response.ok)return entries(await response.text(),channel)
    } catch { /* One unreachable feed must not block the other channels. */ }
    return []
  }))
  const videos=Array.from(new Map(results.flat().map(row=>[row.id,row])).values())
    .sort((a,b)=>Date.parse(b.published)-Date.parse(a.published))
  return Response.json({videos,available:results.filter(r=>r.length).length,total:channels.length},{
    headers:{'Cache-Control':videos.length?'public, s-maxage=1800, stale-while-revalidate=300':'public, s-maxage=120'}
  })
}
