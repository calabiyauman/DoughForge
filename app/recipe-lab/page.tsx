import { library } from '@/lib/trends/videoLibrary'
import { FirstPartyAnalyticsBeacon } from '@/components/analytics/FirstPartyAnalyticsBeacon'
import { AppChrome } from '@/components/brand/AppChrome'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { WorkspaceSuspendedError } from '@/lib/workspace/errors'
import { getWorkspaceActor } from '@/lib/workspace/session'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { calendarDateInTimeZone, getWorkspaceSnapshot } from '@/lib/workspace/service'
import { roleAllows } from '@/lib/workspace/authorization'
import { latestPrice } from '@/lib/workspace/recipeLab'
import { Lab } from './Lab'
import './lab.css'

export const dynamic='force-dynamic'
export const metadata={title:'Recipe Lab | DoughForge'}
export default async function Page({searchParams}:{searchParams:{topic?:string; video?:string}}) {
  const actor=isWorkspaceConfigured()?await getWorkspaceActor():null
  // A paused bakery gets the public page, without its stock or prices.
  const snapshot=actor?await getWorkspaceSnapshot(await getMongoWorkspaceStore(),actor).catch(error=>{
    if (error instanceof WorkspaceSuspendedError) return null
    throw error
  }):null
  const bakery=snapshot && roleAllows(snapshot.membership.role,'write-inventory')?snapshot:null
  const topic=typeof searchParams.topic==='string'?searchParams.topic.slice(0,100):''
  const video=typeof searchParams.video==='string' && /^[a-zA-Z0-9_-]{11}$/.test(searchParams.video)?searchParams.video:''
  const study=library.find(group=>group.ids.includes(video))
  const today=bakery?calendarDateInTimeZone(new Date(),bakery.bakery.timezone):''
  return <AppChrome><FirstPartyAnalyticsBeacon path="/recipe-lab" surface="doughforge" /><main id="main-content" className="recipe-lab">
    <a href="/studio.html#videos">← Bakery videos</a>
    <Lab topic={study?study.idea+'. '+study.trial:topic} video={video} bakeryId={bakery?.bakery.id}
      ai={Boolean(bakery && process.env.OPENAI_API_KEY?.trim())}
      stock={bakery?.ingredients.map(item=>({id:item.id,name:item.name,unit:item.unit,onHand:item.onHandQuantity,
        price:latestPrice(item,bakery.inventoryEvents,today)}))??[]}
      catalog={bakery?.catalog.map(({id,name,priceCents})=>({id,name,priceCents,exists:bakery.recipes.some(r=>r.catalogItemId===id)}))??[]}/>
  </main></AppChrome>
}
