import type { TrendsPayload } from '@/lib/trends/types'
import { convert } from '@/lib/workspace/recipeLab'
import type { Ingredient, IngredientUnit } from '@/lib/workspace/types'
import { unsafeChat, unsafeRecord } from './safety'
import type { TokenUsage } from './state'

export const PLAN_UNITS = ['g', 'ml', 'each'] as const
export type PlanUnit = (typeof PLAN_UNITS)[number]

export type PlanLine = { name: string; quantity: number; unit: PlanUnit; costCents: number; costFrom: 'inventory' | 'estimate' }

export type ProductPlan = {
  name: string
  description: string
  category: string
  yieldQuantity: number
  ingredients: PlanLine[]
  method: string
  recipeFrom: 'owner' | 'web' | 'estimate'
  batchCostCents: number
  packagingCents: number
  costCents: number
  priceCents: number
  localLowCents: number
  localHighCents: number
  localPricesFrom: 'web' | 'estimate'
  area: string
}

export type Research = {
  description: string
  category: string
  yieldQuantity: number
  ingredients: { name: string; quantity: number; unit: PlanUnit; costCents: number }[]
  method: string
  packagingCents: number
  localLowCents: number
  localHighCents: number
  searched: boolean
}

export type ChatImage = { caption: string; type: 'image/jpeg' | 'image/webp' | 'image/png'; data: string }

export type Area = { city: string; region: string; timezone: string }

// Outside services the assistant may use. Left out in tests and the demo.
export interface Creative {
  trends(): Promise<TrendsPayload | null>
  research(request: { product: string; ownerRecipe: string | null; area: Area }, signal: AbortSignal): Promise<{ research: Research; usage: TokenUsage }>
  search(question: string, area: Area, signal: AbortSignal): Promise<{ findings: string; searched: boolean; usage: TokenUsage }>
  image(prompt: string, shape: ImageShape, signal: AbortSignal): Promise<{ image: Omit<ChatImage, 'caption'>; usage: TokenUsage }>
  specialties(bakeryId: string): Promise<{ specialties: string[]; topics: string[] }>
}

export const IMAGE_SHAPES = ['square', 'portrait', 'landscape'] as const
export type ImageShape = (typeof IMAGE_SHAPES)[number]

// What one turn produced besides text.
export type Turn = {
  signal: AbortSignal
  charge: (usage: TokenUsage) => Promise<void>
  plan: ProductPlan | null
  planned: boolean
  image: ChatImage | null
  searches: number
}

export function plain(value: unknown, max: number): string {
  if (typeof value !== 'string') return ''
  const text = value.normalize('NFC')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\(?https?:\/\/\S+\)?/gi, '')
    .replace(/\b(?:www\.)?[a-z0-9-]+\.(?:com|org|net|co|io|edu|gov|us|uk|ca)\b\S*/gi, '')
    .replace(/[<>@*#`]/g, ' ')
    .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .trim()
  return text && !unsafeRecord(text) ? text : ''
}

export function findings(value: string, max = 2500): string {
  const text = value
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\(?https?:\/\/\S+\)?/gi, '')
    .replace(/\bwww\.\S+/gi, '')
    .replace(/[<>]/g, ' ')
    .trim()
    .slice(0, max)
  return unsafeChat(text) ? '' : text
}

const key = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

export function savedIngredient(inventory: Ingredient[], name: string): Ingredient | undefined {
  const wanted = key(name)
  return inventory.find(row => key(row.name) === wanted)
}

export function inUnit(quantity: number, from: IngredientUnit, to: IngredientUnit): number | null {
  const amount = convert(quantity, from, to)
  return amount === null ? null : Math.max(1, Math.round(amount))
}

// Ingredients are usually about a third of a bakery's price.
const MARKUP = 3

export function pricePlan(name: string, research: Research, inventory: Ingredient[], area: Area, ownerRecipe: boolean): ProductPlan {
  const ingredients = research.ingredients.map((line): PlanLine => {
    const saved = savedIngredient(inventory, line.name)
    const used = saved?.costPerUnitCents ? convert(line.quantity, line.unit, saved.unit) : null
    if (saved?.costPerUnitCents && used !== null) {
      return { ...line, name: saved.name, costCents: Math.max(1, Math.round(used * saved.costPerUnitCents)), costFrom: 'inventory' }
    }
    return { ...line, costCents: Math.max(1, line.costCents), costFrom: 'estimate' }
  })
  const batchCostCents = ingredients.reduce((sum, line) => sum + line.costCents, 0)
  const costCents = Math.max(1, Math.ceil(batchCostCents / research.yieldQuantity) + research.packagingCents)
  const fromCost = costCents * MARKUP
  const { localLowCents, localHighCents } = research
  const local = (localLowCents + localHighCents) / 2
  // Lean toward local prices, and never go below twice the cost.
  const target = Math.max(costCents * 2, fromCost <= localHighCents ? Math.max(fromCost, local) : fromCost)
  const priceCents = Math.max(25, Math.round(target / 25) * 25)
  const from = research.searched ? 'web' : 'estimate'
  return {
    name: name.charAt(0).toUpperCase() + name.slice(1), description: research.description, category: research.category, yieldQuantity: research.yieldQuantity,
    ingredients, method: research.method, recipeFrom: ownerRecipe ? 'owner' : from,
    batchCostCents, packagingCents: research.packagingCents, costCents, priceCents,
    localLowCents, localHighCents, localPricesFrom: from,
    area: [area.city, area.region].filter(Boolean).join(', ') || 'the United States',
  }
}
