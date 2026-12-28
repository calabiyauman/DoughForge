import assert from 'node:assert/strict'
import test from 'node:test'
import { matchLine, readList, readQuote, videoMethod, videoNotesText, type Stock } from '../lib/workspace/labAssistant'
import { batchCost, lineCost } from '../lib/workspace/recipeLab'

test('local import keeps each ingredient or rejects the whole paste',()=>{
  const draft=readList('Makes 12\n250g flour\n1.5 cups Milk\n2 each eggs')
  assert.equal(draft?.count,'12')
  assert.deepEqual(draft?.lines[1],{name:'Milk',quantity:1.5,unit:'cup'})
  assert.equal(readList('250g flour\npinch salt'),null)
  assert.equal(readList('Makes 0\n2 each eggs'),null)
  assert.equal(readList('0 g flour'),null)
  assert.equal(readList('2 each eggs')?.count,'')
})

test('one price answer handles dollar, slash, and per formats without guessing',()=>{
  for(const value of ['$12 for 5 lb','12 / 5 lbs','12 per 5lb']){
    assert.deepEqual(readQuote(value),{dollars:'12',size:'5',packUnit:'lb'})
  }
  for(const value of ['free','$8','4 per 0 kg','12 for 1 carton','12.345 for 2 kg'])assert.equal(readQuote(value),null)
})

test('match only unique names with compatible units and retain quotes on revisions',()=>{
  const item:Stock={id:'1',name:'Flour',onHand:0,unit:'kg',price:{label:'Inventory',size:1,cents:200}}
  const line={name:' flour ',quantity:500,unit:'g' as const}
  const row=matchLine(line,[item])
  assert.equal(row.dollars,'2')
  assert.equal(row.packUnit,'kg')
  assert.equal(matchLine({...line,quantity:600},[item],[{...row,dollars:'4'}]).dollars,'4')
  assert.equal(matchLine({...line,name:'Cake flour'},[item],[row]).dollars,'')
  assert.equal(matchLine({...line,unit:'cup'},[item],[row]).id,'')
  assert.equal(matchLine(line,[item,item]).id,'')
  assert.equal(matchLine(line,[{...item,price:{label:'Purchase 2026-12-01',size:100,cents:900}}]).dollars,'')
})

test('sample price summary includes all three ingredients and labor',()=>{
  const costs=[lineCost('250','g','500','g','4.50'),lineCost('180','g','1000','g','2.40'),lineCost('1','each','12','each','3.60')]
  const batch=batchCost(costs,'12','20','18','1.20','2.50','50')
  assert.equal(batch?.each.toFixed(2),'0.85')
  assert.equal(batch?.suggested,1.70)
  assert.equal(batch?.contribution?.toFixed(2),'19.82')
})

test('notes on a video become a method and one clear message, without empty headings',()=>{
  const notes={makes:'12',ingredients:'250 g flour\n2 each eggs',steps:'Mix 3 minutes. Bake 12 minutes.',oven:'350°F'}
  assert.equal(videoMethod(notes),'Oven: 350°F. Mix 3 minutes. Bake 12 minutes.')
  assert.equal(videoNotesText('Sugar cookies',notes),'Sugar cookies\nMakes 12\nIngredients:\n250 g flour\n2 each eggs\nSteps and times:\nMix 3 minutes. Bake 12 minutes.\nOven: 350°F')
  assert.equal(videoNotesText('Sugar cookies',{makes:'',ingredients:'',steps:' ',oven:''}),'Sugar cookies')
  assert.equal(videoMethod({makes:'',ingredients:'',steps:'',oven:''}),'')
})
