'use client'

import { useState } from 'react'
import { useWorkspaceBackend } from '@/components/workspace/backend'
import { INGREDIENT_UNITS, type IngredientUnit as Unit } from '@/lib/workspace/types'
import { amount, batchCost, convert, lineCost, parseDraft, wholePacks } from '@/lib/workspace/recipeLab'

import { matchLine, blank, readList, readQuote, videoMethod, videoNotesText, type Stock, type Row, type VideoNotes } from '@/lib/workspace/labAssistant'
type Product={id:string;name:string;priceCents:number;exists:boolean}
// "bakeryId" is set when this person can save recipes, and "signedIn" when they have an account.
type Props={topic:string;video:string;bakeryId?:string;signedIn?:boolean;ai:boolean;sampleDraft?:boolean;liveAi?:boolean;stock:Stock[];catalog:Product[]}
const money=(n:number|null|undefined)=>n==null?'—':n.toLocaleString('en-US',{style:'currency',currency:'USD'})

async function frame(file:File) {
  if (file.size>10000000 || !['image/jpeg','image/png','image/webp'].includes(file.type)) throw Error()
  const photo=await createImageBitmap(file)
  const canvas=document.createElement('canvas')
  const ratio=Math.min(1,960/Math.max(photo.width,photo.height))
  canvas.width=Math.round(photo.width*ratio)
  canvas.height=Math.round(photo.height*ratio)
  canvas.getContext('2d')!.drawImage(photo,0,0,canvas.width,canvas.height)
  photo.close()
  const result=canvas.toDataURL('image/jpeg',.8)
  if (result.length>1000000) throw Error()
  return result
}

export function Lab({topic,video,bakeryId,signedIn,ai,sampleDraft,liveAi,stock,catalog}:Props) {
  const drafting=ai||!!sampleDraft||!!liveAi
  const {request:send}=useWorkspaceBackend()
  const [notes,setNotes]=useState(topic), [image,setImage]=useState('')
  // Filled in when someone starts from a video. "notes" is then just the name.
  const [seen,setSeen]=useState<VideoNotes>({makes:'',ingredients:'',steps:'',oven:''})
  const [rows,setRows]=useState([blank()]), [method,setMethod]=useState('')
  const [units,setUnits]=useState('12'), [sale,setSale]=useState(''), [target,setTarget]=useState('50')
  const [minutes,setMinutes]=useState('0'), [rate,setRate]=useState('0'), [extras,setExtras]=useState('0')
  const [busy,setBusy]=useState(false), [message,setMessage]=useState(''), [product,setProduct]=useState('')
  const [saved,setSaved]=useState<string[]>([])
  const [active,setActive]=useState(false), [sample,setSample]=useState(false)
  const [change,setChange]=useState(''), [quote,setQuote]=useState(''), [issue,setIssue]=useState('')
  const [editing,setEditing]=useState<number|null>(null)
  const [undo,setUndo]=useState<{rows:Row[];method:string;units:string}|null>(null)
  const chosen=catalog.find(p=>p.id===product)
  const next='/recipe-lab?'+new URLSearchParams({topic,video})
  function patch(i:number,changes:Partial<Row>){
    setRows(old=>old.map((row,k)=>k===i?{...row,...changes}:row))
  }
  const details=rows.map(row=>{
    const item=stock.find(s=>s.id===row.id)
    const quantity=convert(Number(row.quantity),row.unit,item?.unit??row.unit)
    const cost=lineCost(row.quantity,row.unit,row.size,row.packUnit,row.dollars)
    const pack=convert(Number(row.size),row.packUnit,item?.unit??row.unit)
    const short=quantity===null?null:Math.max(0,quantity-(item?.onHand??0))
    const packs=cost!==null&&short!==null&&pack?wholePacks(short,pack):null
    const previous=item?.price
    const comparison=item && previous?lineCost(row.quantity,row.unit,String(previous.size),item.unit,String(previous.cents/100)):null
    return {item,cost,quantity,short,packs,previous,comparison}
  })
  const unique=new Set(rows.map(r=>r.id||r.name.trim().toLowerCase())).size===rows.length
  const ready=unique&&rows.every(r=>r.name.trim())&&details.every(d=>d.quantity!==null)
  const totals=ready?batchCost(details.map(d=>d.cost),units,minutes,rate,extras,sale,target):null
  const cash=totals?details.reduce((sum,d,i)=>sum+d.packs!*Number(rows[i].dollars),0):null
  const canSave=ready&&chosen&&Number.isInteger(amount(units))&&details.every(d=>d.item&&d.quantity!==null&&d.quantity>0&&Number.isInteger(d.quantity))
  function start(nextRows:Row[],count:string,example=false) {
    setRows(nextRows)
    setUnits(count)
    setActive(true)
    setSample(example)
    setMessage('')
    setQuote('')
    setIssue('')
    setEditing(null)
    window.scrollTo(0,0)
  }
  function costNotes() {
    const parsed=readList((seen.makes.trim()?`Makes ${seen.makes.trim()}\n`:'')+seen.ingredients)
    if (!parsed) return setMessage('Put each ingredient on its own line with an amount and unit, like 250 g flour or 2 each eggs. “How many it makes” should be a number.')
    const steps=videoMethod(seen)
    start(parsed.lines.map(line=>matchLine(line,stock)),parsed.count)
    setMethod(steps)
    if(steps.length>500)setMessage('Your steps are longer than 500 characters. Shorten them before you save.')
  }
  function paste() {
    const parsed=readList(topic&&notes.startsWith(topic+'\n')?notes.slice(topic.length):notes)
    if (!parsed) return setMessage('Use one ingredient per line, like 250 g flour or 2 each eggs. Include Makes 12 for the yield. No lines were imported.')
    start(parsed.lines.map(line=>matchLine(line,stock)),parsed.count)
  }
  function example() {
    start([['Peanut butter','250','500','4.50'],['Sugar','180','1000','2.40'],['Eggs','1','12','3.60']]
      .map(([name,q,size,dollars],i)=>({...blank(name,q,i===2?'each':'g'),size,dollars,supplier:'Sample'})),'12',true)
    setSale('2.50')
    setMinutes('20')
    setRate('18')
    setExtras('1.20')
    setMethod('Mix, portion into 12 cookies and flatten with a fork. Test at 350°F for 10–12 minutes. Check doneness and cool. Contains peanuts and egg.')
  }
  const missing=details.findIndex((d,i)=>!rows[i].name.trim()||d.quantity===null||d.cost===null)
  const current=missing<0?null:rows[missing]
  const countMissing=details.filter((d,i)=>!rows[i].name.trim()||d.quantity===null||d.cost===null).length
  const canRevise=!!parseDraft({yieldQuantity:Number(units),method,ingredients:rows.map(r=>({...r,quantity:Number(r.quantity)}))})
  async function request(action:'save'|'draft'|'revise') {
    if (action==='save' && !confirm('Have you tested this recipe and checked the ingredients and yield? '+(chosen?.exists||saved.includes(product)?'Replace the current recipe for ':'Save recipe for ')+chosen?.name+'?')) return
    setBusy(true)
    setMessage('')
    try {
      const draft=action!=='save'
      const body=action==='revise'?{bakeryId,notes:change,image:'',current:{method,yieldQuantity:Number(units),
        ingredients:rows.map(({name,unit,quantity})=>({name,unit,quantity:Number(quantity)}))}}:
        draft?{bakeryId,notes:(video?videoNotesText(notes,seen):notes.trim())||'Suggest a test recipe for this bakery photo.',image}:{bakeryId,catalogItemId:product,notes:method,yieldQuantity:Number(units),
        ingredients:details.map(d=>({ingredientId:d.item?.id,quantity:d.quantity}))}
      let response=liveAi&&draft
        ? await fetch('/api/demo/recipe',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({notes:body.notes,current:action==='revise'?body.current:undefined})})
        : await send('/api/workspace/'+(draft?'recipe-lab':'recipes'),{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
      let data=await response.json()
      if (!response.ok&&liveAi&&draft) {
        response=await send('/api/workspace/recipe-lab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
        data=await response.json()
      }
      if (!response.ok) return setMessage(data.error||'Check your inputs and try again.')
      if (!draft) {
        setSaved(old=>[...old,product])
        return setMessage('Saved the kitchen recipe for '+chosen?.name+'. Quotes and pricing remain in this worksheet.')
      }
      const result=parseDraft(data)
      if (!result) return setMessage('Draft unavailable. Continue manually.')
      if (typeof data.reply==='string'&&data.reply.trim()) setMessage(data.reply.trim())
      if(action==='revise')setUndo({rows,method,units})
      start(result.ingredients.map(l=>matchLine(l,stock,action==='revise'?rows:[])),String(result.yieldQuantity))
      setMethod(result.method)
      setChange('')
      setImage('')
    } catch {setMessage('Could not confirm the request. Check your kitchen before retrying.')}
    finally {setBusy(false)}
  }
  function field(label:string,value:string,change:(s:string)=>void) {
    return <label>{label}<input type="number" step="any" min="0" value={value} onChange={e=>change(e.target.value)}/></label>
  }
  function measure(label:string,value:Unit,change:(u:Unit)=>void){
    return <label>{label}<select value={value} onChange={e=>change(e.target.value as Unit)}>{INGREDIENT_UNITS.map(u=><option key={u}>{u}</option>)}</select></label>
  }
  const status=(busy||message)&&<p className="lab-status" role="status">{busy?'Working…':message} <button disabled={busy} onClick={()=>setMessage('')}>Dismiss</button></p>
  if(!active)return <fieldset disabled={busy} className="lab-start">
    <span className="eyebrow">Recipe Lab</span>
    <h1 tabIndex={-1}>{video?'Write down what you see':'What are you baking?'}</h1>
    {video&&<>
      <p>Watch the video and note what you see. {ai||liveAi?'DoughForge drafts a recipe from your notes and picture.':sampleDraft?'This demo fills in a sample recipe from the bakery’s ingredients.':'Then work out what a batch costs.'} DoughForge doesn’t watch the video.</p>
      <a href={'https://www.youtube.com/watch?v='+video} target="_blank" rel="noreferrer">Open the video on YouTube ↗</a>
    </>}
    <section className="composer">
      {video?<div className="lab-notes">
        <label>What is it?<input value={notes} maxLength={200} onChange={e=>setNotes(e.target.value)}/></label>
        <label>Ingredients and amounts<textarea rows={5} maxLength={1200} value={seen.ingredients} placeholder={'One on each line\n250 g flour\n2 each eggs'} onChange={e=>setSeen({...seen,ingredients:e.target.value})}/></label>
        <label>Steps and times<textarea rows={4} maxLength={1200} value={seen.steps} placeholder="Cream butter and sugar 3 minutes. Chill 30 minutes. Bake 12 minutes." onChange={e=>setSeen({...seen,steps:e.target.value})}/></label>
        <div className="lab-grid">
          <label>Oven temperature<input value={seen.oven} maxLength={60} placeholder="350°F" onChange={e=>setSeen({...seen,oven:e.target.value})}/></label>
          <label>How many it makes<input value={seen.makes} maxLength={5} inputMode="numeric" placeholder="12" onChange={e=>setSeen({...seen,makes:e.target.value})}/></label>
        </div>
      </div>:<textarea aria-label="Baking idea or ingredients" rows={4} maxLength={3000} value={notes}
        onChange={e=>setNotes(e.target.value)}
        placeholder={drafting?'Tell me what you want to bake, or ask for a change.':'Paste ingredients, one per line.\nMakes 12\n250 g flour\n2 each eggs'}/>}
      <div className="lab-actions">
        {ai&&<label key={String(!!image)} className="attach">{image?'Change photo':'+ Add photo'}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={async e=>{
          const input=e.target, file=input.files?.[0]
          setImage('')
          if(!file)return
          setBusy(true)
          try {setImage(await frame(file));setMessage('Photo added.')}
          catch {input.value='';setMessage('Select a smaller JPG, PNG or WebP under 10 MB.')}
          finally {setBusy(false)}
        }}/></label>}
        {image&&<button className="quiet" onClick={()=>{setImage('');setMessage('')}}>Remove photo</button>}
        <button className={drafting?'quiet':''} onClick={video?costNotes:paste}>{video?'Work out the cost':'Use ingredient list'}</button>
        {drafting&&<button disabled={!(video?seen.ingredients.trim()||seen.steps.trim():notes.trim())&&!image} onClick={()=>request('draft')}>Draft my recipe →</button>}
      </div>
    </section>
    {ai||liveAi?<p>Tell DoughForge what you want to bake, then ask for changes. Drafting sends your text to OpenAI. You still enter what you pay for each ingredient.</p>:
      sampleDraft?<p>This demo fills in a sample recipe from Sample Street Bakery’s ingredients. In your own workspace, Recipe Lab can draft from your notes.</p>:
      <p>{!bakeryId&&!signedIn&&<><a href={'/sign-in?next='+encodeURIComponent(next)}>Sign in for AI drafts from your notes or a photo</a> · </>}You type in what you pay for each ingredient.</p>}
    <div className="lab-actions">
      <button className="quiet" onClick={example}>Try a cookie example</button>
      <button className="quiet" onClick={()=>{start([blank()],'');setEditing(0)}}>Start from scratch</button>
    </div>
    {status}
  </fieldset>

  return <>
    <fieldset disabled={busy}>
      <div className="lab-actions"><span className="eyebrow">{sample?'Example · Made-up prices':'Recipe Lab · Test batch'}</span>
      <button className="quiet" onClick={()=>{if(confirm('Discard this worksheet and start again?'))window.location.reload()}}>Start over</button></div>
      <h1>{sample?'Peanut butter cookies':chosen?.name||(readList(notes)?'Your test batch':'')||notes.split('\n')[0].slice(0,64)||'Your test batch'}</h1>
      {video&&!sample&&<a target="_blank" rel="noreferrer" href={'https://www.youtube.com/watch?v='+video}>Open the video on YouTube ↗</a>}
      <div className="lab-grid">
        {field('Sellable units',units,setUnits)}{field('Price per unit ($)',sale,setSale)}
      </div>
      {totals?<><dl className="lab-grid">
        <div><dt>Cost per unit</dt><dd>{money(totals.each)}</dd></div>
        <div><dt>Price for {target}% margin</dt><dd>{money(totals.suggested)}</dd></div>
        <div><dt>Left after batch costs</dt><dd>{money(totals.contribution)}</dd></div>
      </dl>
      <p>{money(totals.total)} per batch · {money(cash)} for whole packs{totals.margin!==null?' · '+totals.margin.toFixed(1)+'% margin':''}. Assumes all units sell. Batch costs are the ingredients, labor and other costs you enter here.</p>
      {(!Number(minutes)||!Number(rate)||!Number(extras))&&<p>Includes {money(Number(minutes)*Number(rate)/60)} labor and {money(Number(extras))} other costs. Review before pricing.</p>}</>:null}
      {current&&editing===null&&<section className="lab-question" key={missing}>
        <span className="eyebrow">{countMissing} {countMissing===1?'ingredient needs':'ingredients need'} review</span>
        {current.name&&amount(current.quantity)&&details[missing].quantity!==null?<>
          <h2>What do you pay for {current.name}?</h2>
          {details[missing].previous&&<button onClick={()=>{
            const {previous,item}=details[missing]
            patch(missing,{supplier:previous!.label,size:String(previous!.size),packUnit:item!.unit,dollars:String(previous!.cents/100)})
            setQuote('');setIssue('')
          }}>Use {details[missing].previous!.label} · {money(details[missing].previous!.cents/100)} for {details[missing].previous!.size} {details[missing].item!.unit}</button>}
          {details[missing].previous&&<p>Confirm the pack unit matches your receipt before using it.</p>}
          <form className="lab-actions" onSubmit={e=>{
            e.preventDefault()
            const price=readQuote(quote)
            if(!price||convert(1,current.unit,price.packUnit)===null)return setIssue('Use a price and compatible pack size, like $8 for 500 '+current.unit+'.')
            patch(missing,{...price,supplier:''})
            setIssue('');setQuote('')
          }}>
            <input aria-label={'Pack price for '+current.name} placeholder={'$8 for '+(current.unit==='each'?'12':'500')+' '+current.unit} value={quote} onChange={e=>setQuote(e.target.value)}/>
            <button>Apply price</button>
          </form>
          {issue&&<p role="alert">{issue}</p>}
        </>:<h2>Check ingredient {missing+1}</h2>}
        <button className="quiet" onClick={()=>{setEditing(missing);setQuote('');setIssue('');requestAnimationFrame(()=>document.getElementById('line-'+missing)?.scrollIntoView())}}>Edit ingredient</button>
      </section>}
      {!totals&&!current&&<p role="status">Check your whole yield, duplicate ingredients and batch costs below.</p>}
      {drafting&&!sample&&canRevise&&<section className="composer">
        <label>{ai||liveAi?'Ask for a change':'Adjust this sample draft'}<input value={change} maxLength={1000} onChange={e=>setChange(e.target.value)} placeholder="Make 24 instead, and use less sugar"/></label>
        <button disabled={!change.trim()} onClick={()=>request('revise')}>Revise draft</button>
        <p>{ai||liveAi?'Sends the recipe and request to OpenAI. Your prices stay here. Recheck yield, labor and quotes after changes.':'This demo updates the sample draft in this tab. Recheck yield, labor and quotes after changes.'}</p>
      </section>}
      {undo&&<button className="quiet" onClick={()=>{start(undo.rows,undo.units);setMethod(undo.method);setUndo(null)}}>Undo recipe revision</button>}
      <section>
        <h2>Ingredients · {money(totals?.ingredients)}</h2>
        {!sample&&<p>Prices are what you type in{stock.length?', or what you’ve saved with your ingredients':''}.</p>}
        {rows.map((row,i)=>{
          const {item,previous,cost,quantity,packs,comparison,short}=details[i]
          return <article key={i} id={'line-'+i}>
            <button aria-expanded={editing===i} className="line-toggle" onClick={()=>{setQuote('');setIssue('');setEditing(editing===i?null:i)}}>
              <span>{row.name||'New ingredient'} · {row.quantity} {row.unit}{item?' · Kitchen':''}</span>
              <span>{cost===null?'Review':money(cost)} {editing===i?'−':'+'}</span>
            </button>
            <div className="print-line">{row.name} · {row.quantity} {row.unit} · {money(cost)} used · {row.supplier} {row.dollars?'$'+row.dollars+' for '+row.size+' '+row.packUnit:''} · Buy {packs??'—'} packs</div>
            {editing===i&&<>
            <div className="lab-grid">
              <label>Ingredient {i+1}<input value={row.name} readOnly={!!item} onChange={e=>patch(i,{name:e.target.value,dollars:'',size:'',supplier:''})}/></label>
              {stock.length>0&&<label>Match stock<select value={row.id} onChange={e=>{
                const match=stock.find(s=>s.id===e.target.value)
                patch(i,{id:e.target.value,name:match?.name??row.name,size:'',dollars:'',supplier:'',packUnit:match?.unit??row.unit})
              }}><option value="">Manual quote</option>{stock.map(s=><option value={s.id} key={s.id}>{s.name} · {s.unit}</option>)}</select></label>}
              {field('Batch quantity',row.quantity,quantity=>patch(i,{quantity}))}
              {measure('Recipe unit',row.unit,unit=>patch(i,{unit}))}
            </div>
            {item&&<p>On hand {item.onHand} {item.unit} · {short==null?'Check units':'Short '+Number(short.toFixed(4))+' '+item.unit}</p>}
            {previous&&item&&<p>{previous.label} · {money(previous.cents/100)} for {previous.size} {item.unit} · {money(comparison)} per batch. Verify the original unit.
              <button className="quiet" onClick={()=>patch(i,{supplier:previous.label,size:String(previous.size),packUnit:item.unit,dollars:String(previous.cents/100)})}>Use this price</button></p>}
            <div className="lab-grid">
              <label>Supplier or store<input value={row.supplier} onChange={e=>patch(i,{supplier:e.target.value})}/></label>
              {field('Pack size',row.size,size=>patch(i,{size}))}
              {measure('Pack unit',row.packUnit,packUnit=>patch(i,{packUnit}))}
              {field('Pack price ($)',row.dollars,dollars=>patch(i,{dollars}))}
            </div>
            <p><strong>{money(cost)} used</strong> · {packs??'—'} packs to buy {quantity===null||convert(1,row.unit,row.packUnit)===null?' · Incompatible units. Weigh the ingredient first.':''}</p>
            {rows.length>1&&<button className="quiet" onClick={()=>{setRows(rows.filter((_,k)=>k!==i));setEditing(null)}}>Remove ingredient {i+1}</button>}
            <button onClick={()=>setEditing(null)}>Done</button></>}
          </article>
        })}
        <button disabled={rows.length>=40} onClick={()=>{setEditing(rows.length);setRows([...rows,blank()]);setIssue('');setQuote('')}}>Add ingredient</button>
        {!unique&&<p>Combine duplicate ingredient lines to count stock once.</p>}
      </section>
      <details><summary>Labor, packaging and target margin</summary>
        <div className="lab-grid">
          {field('Labor minutes',minutes,setMinutes)}{field('Hourly cost ($)',rate,setRate)}
          {field('Other batch costs ($)',extras,setExtras)}{field('Target margin (%)',target,setTarget)}
        </div>
        <p>Include packaging, delivery and waste once. Unmatched lines assume no stock. Use a target from 0 to under 100%.</p>
      </details>
      <details open={!!method}><summary>Test method</summary>
        <textarea aria-label="Test method" maxLength={500} rows={4} value={method} onChange={e=>setMethod(e.target.value)}/>
      </details>
      <div className="print-line">{method} · Labor {minutes} min at ${rate}/hour · Other costs ${extras}</div>
      <p>Verify allergens, method and yield before selling. Print to keep estimates before leaving.</p>
      <button className="quiet" onClick={()=>window.print()}>Print recipe</button>
      {bakeryId&&!sample&&<details><summary>Save to Kitchen</summary>
        {bakeryId&&<label>Kitchen product<select value={product} onChange={e=>{
          setProduct(e.target.value)
          const p=catalog.find(c=>c.id===e.target.value)
          if(p)setSale(String(p.priceCents/100))
        }}><option value="">Select a product</option>{catalog.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}

        <button disabled={!canSave} onClick={()=>request('save')}>Save tested recipe</button>
        <p>Choose a product and match every ingredient to whole stock units. Only quantities, yield and method are saved.</p>
      </details>}
    </fieldset>
    {status}
  </>
}
