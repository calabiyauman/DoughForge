import { amount, convert, type Line } from './recipeLab'
import { INGREDIENT_UNITS, type IngredientUnit as Unit } from './types'

export type Stock={id:string;name:string;unit:Unit;onHand:number;price:{size:number;cents:number;label:string}|null}
export const blank=(name='',quantity='',unit:Unit='g')=>({name,quantity,unit,id:'',size:'',packUnit:unit,dollars:'',supplier:''})
export type Row=ReturnType<typeof blank>
const key=(s:string)=>s.trim().replace(/\s+/g,' ').toLowerCase()

// Never infer a substitute or carry prices across dimensions.
export function matchLine(line:Line, stock:Stock[], prior:Row[]=[]) {
  const compatible=(s:{name:string;unit:Unit})=>key(s.name)===key(line.name)&&convert(1,line.unit,s.unit)!==null
  const previous=prior.filter(compatible)
  const row=blank(line.name,String(line.quantity),line.unit)
  if(previous.length===1 && (previous[0].id||previous[0].dollars))
    return {...previous[0],unit:line.unit,quantity:row.quantity}
  const matches=stock.filter(compatible)
  if(matches.length!==1)return row
  const item=matches[0]
  // Dated purchases need explicit review because their original unit is not stored.
  const price=item.price?.label==='Inventory'?item.price:null
  return {...row,id:item.id,name:item.name,packUnit:item.unit,
    size:price?String(price.size):'',dollars:price?String(price.cents/100):'',supplier:price?.label??''}
}

// Local paste mode deliberately fails on any unrecognized line.
export function readList(input:string) {
  const lines:Line[]=[]
  let count=''
  for(const raw of input.trim().split(/\r?\n/)){
    const text=raw.trim()
    if(!text)continue
    const yieldMatch=text.match(/^(?:makes|yields?|serves)\s*:?\s*(\d+)$/i)
    if(yieldMatch&&!count&&Number(yieldMatch[1])>0&&Number(yieldMatch[1])<=10000){
      count=yieldMatch[1]
      continue
    }
    const m=text.match(/^(\d+(?:\.\d+)?)\s*([a-z]+)\s+(.+)$/i)
    if(!m||!amount(m[1])||m[3].length>80||lines.length>=40)return null
    const unit=m[2].toLowerCase().replace(/s$/,'') as Unit
    if(!INGREDIENT_UNITS.includes(unit))return null
    lines.push({name:m[3].trim(),unit,quantity:Number(m[1])})
  }
  return lines.length?{lines,count}:null
}

// What someone wrote down while watching a video.
export type VideoNotes={makes:string;ingredients:string;steps:string;oven:string}

export const videoMethod=({steps,oven}:VideoNotes)=>[oven.trim()&&`Oven: ${oven.trim()}.`,steps.trim()].filter(Boolean).join(' ')

export const videoNotesText=(name:string,notes:VideoNotes)=>[
  name.trim(), notes.makes.trim()&&`Makes ${notes.makes.trim()}`,
  notes.ingredients.trim()&&`Ingredients:\n${notes.ingredients.trim()}`,
  notes.steps.trim()&&`Steps and times:\n${notes.steps.trim()}`,
  notes.oven.trim()&&`Oven: ${notes.oven.trim()}`,
].filter(Boolean).join('\n')

export function readQuote(input:string){
  const match=input.trim().match(/^\$?(\d+(?:\.\d{1,2})?)\s*(?:for|per|\/)\s*(\d+(?:\.\d+)?)\s*(kg|g|lb|oz|ml|l|each|cup|tbsp|tsp)s?$/i)
  if(!match||!amount(match[1])||!amount(match[2]))return null
  return {dollars:match[1],size:match[2],packUnit:match[3].toLowerCase() as Unit}
}
