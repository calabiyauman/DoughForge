import assert from 'node:assert/strict'
import test from 'node:test'
import { batchCost, convert, latestPrice, lineCost, parseDraft, wholePacks } from '../lib/workspace/recipeLab'
import type { Ingredient, InventoryEvent } from '../lib/workspace/types'

test('pack pricing uses compatible units without rounding sub-cent gram costs',()=>{
  assert.equal(lineCost('1200','g','10','kg','11')?.toFixed(2),'1.32')
  assert.equal(convert(1,'lb','oz'),16)
  assert.equal(convert(1,'cup','tbsp'),16)
  assert.equal(lineCost('1','cup','50','lb','25'),null)
  assert.equal(lineCost('1','each','0','each','1'),null)
  assert.equal(lineCost('1','each','12','each',''),null)
})

test('24 piece batch includes labor and extras, with target price rounded up',()=>{
  const totals=batchCost([1.32,6.75,.65,14.4,3.6,2.8,4.8],'24','90','18','4.5','6.5','50')!
  assert.equal(totals.total.toFixed(2),'65.82')
  assert.equal(totals.contribution?.toFixed(2),'90.18')
  assert.equal(totals.margin?.toFixed(1),'57.8')
  assert.equal(totals.suggested,5.49)
  assert.equal(batchCost([1,null],'1','0','0','0','1','50'),null)
  assert.equal(batchCost([1],'1.5','0','0','0','1','50'),null)
  assert.equal(batchCost([1],'1','0','0','0','','100')?.suggested,null)
  assert.equal(batchCost([3],'1','0','0','0','2','50')?.contribution,-1)
})

test('choose a dated purchase from the right bakery and ingredient only',()=>{
  const item={id:'flour',bakeryId:'A',costPerUnitCents:2} as Ingredient
  const purchase={bakeryId:'A',ingredientId:'flour',kind:'purchase',quantity:1000,costCents:135,
    occurredOn:'2026-12-01',createdAt:'2026-12-01'} as InventoryEvent
  const newer={...purchase,occurredOn:'2026-12-03',costCents:987}
  assert.equal(latestPrice(item,[{...newer,bakeryId:'B'}, {...newer,ingredientId:'salt'},
    {...newer,kind:'waste'}, {...newer,occurredOn:'2027-01-01'},purchase],'2026-12-26')?.cents,135)
  assert.equal(latestPrice(item,[],'2026-12-26')?.cents,2)
})

test('accept a bounded formula and discard invented prices, reject malformed estimates',()=>{
  const line={name:'Butter',quantity:125,unit:'g'}
  const recipe={method:'Mix.',yieldQuantity:12,ingredients:[line]}
  assert.deepEqual(parseDraft({...recipe,ingredients:[{...line,cost:800}]}),recipe)
  for (const bad of [null,{}, {...recipe,method:'x'.repeat(501)}, {...recipe,yieldQuantity:0},
    {...recipe,ingredients:[{...line,unit:'handful'}]}, {...recipe,ingredients:[{...line,quantity:-1}]}]) {
    assert.equal(parseDraft(bad),null)
  }
})

test('buy whole packs for the shortfall only',()=>{
  assert.equal(wholePacks(0,500),0)
  assert.equal(wholePacks(500,500),1)
  assert.equal(wholePacks(501,500),2)
  assert.equal(wholePacks(0.1+0.2,0.3),1)
})
