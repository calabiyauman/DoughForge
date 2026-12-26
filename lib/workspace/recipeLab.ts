import { INGREDIENT_UNITS, type IngredientUnit, type Ingredient, type InventoryEvent } from './types'

const factors: Record<IngredientUnit,[string,number]> = {
  g:['mass',1], kg:['mass',1000], lb:['mass',453.59237], oz:['mass',28.349523125],
  ml:['volume',1], l:['volume',1000], cup:['volume',236.5882365],
  tbsp:['volume',14.78676478125], tsp:['volume',4.92892159375], each:['count',1]
}
export function convert(q:number, from:IngredientUnit, to:IngredientUnit) {
  const [kind, scale] = factors[from]
  return kind === factors[to][0] ? q * scale / factors[to][1] : null
}
export function latestPrice(item:Ingredient, events:InventoryEvent[], today:string) {
  const purchase = events.filter(e=>e.bakeryId===item.bakeryId && e.ingredientId===item.id &&
    e.kind==='purchase' && e.occurredOn<=today && e.quantity>0 && e.costCents!=null && e.costCents>0)
    .sort((a,b)=>b.occurredOn.localeCompare(a.occurredOn)||b.createdAt.localeCompare(a.createdAt))[0]
  // Historical events have no unit snapshot. Require confirmation before applying them.
  return purchase ? {size:purchase.quantity, cents:purchase.costCents!, label:'Purchase '+purchase.occurredOn} :
    item.costPerUnitCents ? {size:1,cents:item.costPerUnitCents,label:'Inventory'} : null
}

export type Line = {name:string; unit:IngredientUnit; quantity:number}
export type Draft = {method:string; yieldQuantity:number; ingredients:Line[]}
export function parseDraft(raw:unknown): Draft | null {
  if (!raw || typeof raw!=='object') return null
  const d=raw as Draft
  if (!Number.isInteger(d.yieldQuantity)||d.yieldQuantity<1||d.yieldQuantity>10000||
      typeof d.method!=='string'||!d.method.trim()||d.method.length>500||
      !Array.isArray(d.ingredients)||!d.ingredients.length||d.ingredients.length>24) return null
  const ingredients:Line[]=[]
  for (const line of d.ingredients) {
    if (!line || typeof line.name!=='string'||!line.name.trim()||line.name.length>80||
       !INGREDIENT_UNITS.includes(line.unit)||!Number.isFinite(line.quantity)||line.quantity<=0||line.quantity>1000000) return null
    ingredients.push({name:line.name.trim(),unit:line.unit,quantity:line.quantity})
  }
  return {ingredients,method:d.method.trim(),yieldQuantity:d.yieldQuantity}
}

export function amount(s:string,allowZero=false) {
  const n=Number(s)
  return s.trim() && Number.isFinite(n) && n<=10000000 && (allowZero?n>=0:n>0) ? n : null
}
export function lineCost(quantity:string, unit:IngredientUnit, size:string, packUnit:IngredientUnit, dollars:string) {
  const q=amount(quantity), pack=amount(size), price=amount(dollars)
  if (!q||!pack||!price) return null
  const used=convert(q,unit,packUnit)
  return used===null ? null : used*price/pack
}

export function wholePacks(short:number, pack:number) {
  if (short<=0) return 0
  const ratio=short/pack
  return Math.max(1,Math.ceil(ratio-Number.EPSILON*ratio*2))
}

export function batchCost(costs:(number|null)[], units:string, minutes:string, hourly:string,
  extras:string, sale:string, target:string) {
  const n=amount(units), time=amount(minutes,true), rate=amount(hourly,true),
    overhead=amount(extras,true), price=amount(sale), margin=amount(target,true)
  if (!n||!Number.isInteger(n)||time===null||rate===null||overhead===null||!costs.length||
      costs.some(c=>c===null||!Number.isFinite(c)||c<=0)) return null
  const ingredients=costs.reduce<number>((sum,c)=>sum+c!,0)
  const total=ingredients+time*rate/60+overhead
  return {ingredients,total,each:total/n,contribution:price?price*n-total:null,
    margin:price?100*(1-total/(price*n)):null,
    suggested:margin!==null&&margin<100?Math.ceil(total/n/(1-margin/100)*100-1e-9)/100:null}
}
