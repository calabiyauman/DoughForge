'use client'

import { useState } from 'react'
import { INGREDIENT_UNITS, type IngredientUnit as Unit } from '@/lib/workspace/types'
import { amount, batchCost, convert, lineCost, parseDraft, wholePacks } from '@/lib/workspace/recipeLab'

type Stock={id:string;name:string;unit:Unit;onHand:number;price:{size:number;cents:number;label:string}|null}
type Product={id:string;name:string;priceCents:number;exists:boolean}
type Props={topic:string;video:string;bakeryId?:string;ai:boolean;stock:Stock[];catalog:Product[]}
const money=(n:number|null|undefined)=>n==null?'—':n.toLocaleString('en-US',{style:'currency',currency:'USD'})
const blank=(name='',quantity='',unit:Unit='g')=>({name,quantity,unit,id:'',size:'',packUnit:unit,dollars:'',supplier:''})
type Row=ReturnType<typeof blank>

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

export function Lab({topic,video,bakeryId,ai,stock,catalog}:Props) {
  const [notes,setNotes]=useState(topic), [image,setImage]=useState('')
  const [rows,setRows]=useState([blank()]), [method,setMethod]=useState('')
  const [units,setUnits]=useState('12'), [sale,setSale]=useState(''), [target,setTarget]=useState('50')
  const [minutes,setMinutes]=useState('0'), [rate,setRate]=useState('0'), [extras,setExtras]=useState('0')
  const [busy,setBusy]=useState(false), [message,setMessage]=useState(''), [product,setProduct]=useState('')
  const [saved,setSaved]=useState<string[]>([])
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
  async function request(action:'save'|'draft') {
    if (action==='draft' && (method||rows.some(r=>r.name||r.quantity||r.dollars)) &&
       !confirm('Replace this working formula and its quotes with a new draft?')) return
    if (action==='save' && !confirm('Have you tested this recipe and checked the ingredients and yield? '+(chosen?.exists||saved.includes(product)?'Replace the current recipe for ':'Save recipe for ')+chosen?.name+'?')) return
    setBusy(true)
    setMessage('')
    try {
      const draft=action==='draft'
      const body=draft?{bakeryId,notes,image}:{bakeryId,catalogItemId:product,notes:method,yieldQuantity:Number(units),
        ingredients:details.map(d=>({ingredientId:d.item?.id,quantity:d.quantity}))}
      const response=await fetch('/api/workspace/'+(draft?'recipe-lab':'recipes'),{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
      const data=await response.json()
      if (!response.ok) return setMessage(data.error||'Check your inputs and try again.')
      if (!draft) {
        setSaved(old=>[...old,product])
        return setMessage('Saved the kitchen recipe for '+chosen?.name+'. Quotes and pricing remain in this worksheet.')
      }
      const result=parseDraft(data)
      if (!result) return setMessage('Draft unavailable. Continue manually.')
      setRows(result.ingredients.map(l=>blank(l.name,String(l.quantity),l.unit)))
      setMethod(result.method)
      setUnits(String(result.yieldQuantity))
      setMessage('Estimated test formula ready. Review each quantity and match ingredients to your inventory.')
    } catch {setMessage('Could not confirm the request. Check your kitchen before retrying.')}
    finally {setBusy(false)}
  }
  function field(label:string,value:string,change:(s:string)=>void) {
    return <label>{label}<input type="number" step="any" min="0" value={value} onChange={e=>change(e.target.value)}/></label>
  }
  function measure(label:string,value:Unit,change:(u:Unit)=>void){
    return <label>{label}<select value={value} onChange={e=>change(e.target.value as Unit)}>{INGREDIENT_UNITS.map(u=><option key={u}>{u}</option>)}</select></label>
  }
  return <>
    <fieldset disabled={busy}>
      <section>
        <h2>01 &nbsp; What are you making?</h2>
        {video&&<a target="_blank" rel="noreferrer" href={'https://www.youtube.com/watch?v='+video}>Watch the source on YouTube ↗</a>}
        <label>Product and observations<textarea maxLength={3000} rows={3} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Describe the crumb, filling, shaping technique and desired batch size."/></label>
        {ai?<><label>Optional still image you have permission to share<input type="file" accept="image/jpeg,image/png,image/webp" onChange={async e=>{
          const input=e.target, file=input.files?.[0]
          setImage('')
          if(!file)return
          setBusy(true)
          try {setImage(await frame(file));setMessage('Frame ready.')}
          catch {input.value='';setMessage('Select a smaller JPG, PNG or WebP under 10 MB.')}
          finally {setBusy(false)}
        }}/></label>
        <p>Generating sends only the observations and selected frame to OpenAI. The original video stays on its platform. API usage may incur charges.</p>
        <button disabled={!notes.trim()} onClick={()=>request('draft')}>Generate test recipe</button></>:
        <p>{bakeryId?'AI is unavailable in this environment.':<a href={'/sign-in?next='+encodeURIComponent(next)}>Sign in as an owner or manager for AI and inventory</a>} You can cost a recipe manually here.</p>}
        <label>Test method and assumptions<textarea maxLength={500} rows={4} value={method} onChange={e=>setMethod(e.target.value)}/></label>
        <p>Test the batch and verify allergens, cooking, storage and yield before selling. This worksheet resets when you leave. Print to keep your estimates.</p>
      </section>
      <section><h2>02 &nbsp; Price the ingredients</h2>
        <p>Enter the whole pack price including delivery. Compare a local quote with your recorded cost. Units use US volume measures and weight ounces.</p>
        {rows.map((row,i)=>{
          const {item,previous,cost,quantity,packs,comparison,short}=details[i]
          return <article key={i}>
            <div className="lab-grid">
              <label>Ingredient {i+1}<input value={row.name} readOnly={!!item} onChange={e=>patch(i,{name:e.target.value})}/></label>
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
            {rows.length>1&&<button className="quiet" onClick={()=>setRows(rows.filter((_,k)=>k!==i))}>Remove ingredient {i+1}</button>}
          </article>
        })}
        <button disabled={rows.length>=40} onClick={()=>setRows([...rows,blank()])}>Add ingredient</button>
        {!unique&&<p>Combine duplicate ingredient lines to count stock once.</p>}
      </section>
      <section><h2>03 &nbsp; Check the margin</h2>
        {bakeryId&&<label>Kitchen product<select value={product} onChange={e=>{
          setProduct(e.target.value)
          const p=catalog.find(c=>c.id===e.target.value)
          if(p)setSale(String(p.priceCents/100))
        }}><option value="">Select a product</option>{catalog.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
        <div className="lab-grid">
          {field('Sellable units',units,setUnits)}{field('Price per unit ($)',sale,setSale)}
          {field('Labor minutes',minutes,setMinutes)}{field('Hourly cost ($)',rate,setRate)}
          {field('Other batch costs ($)',extras,setExtras)}{field('Target margin (%)',target,setTarget)}
        </div>
        <p>Include packaging, utilities and waste in other costs. The estimate assumes all units sell and excludes any expenses you leave out.</p>
        {!totals&&<p>Complete every ingredient, compatible pack price, whole yield and cost field to calculate totals.</p>}
        <dl className="lab-grid">
          {Object.entries({'Ingredients used':money(totals?.ingredients),'Cash for packs':money(cash),'Batch cost':money(totals?.total),'Cost per unit':money(totals?.each),
            'Batch contribution':money(totals?.contribution),'Margin':totals?.margin==null?'—':totals.margin.toFixed(1)+'%','Target unit price':money(totals?.suggested)}).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
        <p>Unmatched ingredients assume zero stock. Use a target from 0 to under 100%.</p>
        <button className="quiet" onClick={()=>window.print()}>Print worksheet</button>
        {bakeryId&&<><button disabled={!canSave} onClick={()=>request('save')}>Save tested recipe</button>
        <p>Choose an existing product and match each line to whole inventory units. Saving keeps quantities, yield and method. Prices, quotes and stock stay unchanged.</p></>}
      </section>
    </fieldset>
    {(busy||message)&&<p className="lab-status" role="status">{busy?'Working…':message} <button disabled={busy} onClick={()=>setMessage('')}>Dismiss</button></p>}
  </>
}
