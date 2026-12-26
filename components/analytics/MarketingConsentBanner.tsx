'use client'

import { useEffect, useState } from 'react'
import { DEFAULT_MARKETING_CONSENT } from '@/lib/workspace/analytics'
import type { MarketingConsent } from '@/lib/workspace/types'

export function MarketingConsentBanner({storageKey,providers,notifyMarketingConsentChanged}:{
  storageKey:string
  providers:string
  notifyMarketingConsentChanged:(choice:MarketingConsent)=>void
}) {
  const [editing,setEditing]=useState(false)
  const [choice,setChoice]=useState<MarketingConsent|null>()
  const [error,setError]=useState(false)
  useEffect(()=>{
    const sync=()=>{
      let stored=null
      try {stored=window.localStorage.getItem(storageKey)} catch { /* keep tracking off */ }
      const selected=stored==='granted'||stored==='denied'?stored:null
      setChoice(selected)
      notifyMarketingConsentChanged(selected??DEFAULT_MARKETING_CONSENT)
    }
    sync()
    window.addEventListener('storage',sync)
    return ()=>window.removeEventListener('storage',sync)
  },[storageKey,notifyMarketingConsentChanged])

  function save(next:MarketingConsent) {
    try {
      window.localStorage.setItem(storageKey,next)
      setError(false)
    } catch {
      setError(true)
      notifyMarketingConsentChanged('denied')
      return
    }
    setChoice(next)
    setEditing(false)
    notifyMarketingConsentChanged(next)
  }

  if(choice===undefined)return null
  if(choice&&!editing)return <div className="df-consent-quiet">
    <button type="button" onClick={()=>setEditing(true)}>Privacy settings</button>
  </div>
  return <section className="df-consent" role="dialog" aria-labelledby="df-consent-title" aria-describedby="df-consent-copy">
    <h2 id="df-consent-title">Allow ad measurement?</h2>
    <p id="df-consent-copy">This bakery uses {providers} to see which ads bring people here. If you allow it, those services can receive visit data and use cookies. You can order either way.</p>
    {choice&&<p>Ad measurement is {choice==='granted'?'on':'off'} for this bakery.</p>}
    {error&&<p role="alert">Your browser couldn’t save this choice. Ad measurement is off for this visit.</p>}
    <div className="df-consent-actions">
      <button type="button" onClick={()=>save('denied')}>{choice==='granted'?'Turn off ad measurement':'No thanks'}</button>
      <button type="button" onClick={()=>save('granted')}>{choice==='granted'?'Keep it on':'Allow ad measurement'}</button>
    </div>
  </section>
}
