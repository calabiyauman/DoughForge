import { library } from '@/lib/trends/videoLibrary'
import { latestPrice } from './recipeLab'
import type { WorkspaceSnapshot } from './types'

export type LabSearch = { topic?: string; video?: string }

// What the Recipe Lab starts with when it's opened from a video or a topic.
export function labStart({ topic, video }: LabSearch): { topic: string; video: string } {
  const id = typeof video === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(video) ? video : ''
  const study = library.find((group) => group.ids.includes(id))
  return { video: id, topic: study ? `${study.idea}. ${study.trial}` : typeof topic === 'string' ? topic.slice(0, 100) : '' }
}

// The bakery's own stock, prices and products, for people who can save a recipe.
export function labBakery(snapshot: Pick<WorkspaceSnapshot, 'bakery' | 'ingredients' | 'inventoryEvents' | 'catalog' | 'recipes'>, today: string) {
  return {
    bakeryId: snapshot.bakery.id,
    stock: snapshot.ingredients.map((item) => ({
      id: item.id, name: item.name, unit: item.unit, onHand: item.onHandQuantity, price: latestPrice(item, snapshot.inventoryEvents, today),
    })),
    catalog: snapshot.catalog.map(({ id, name, priceCents }) => ({ id, name, priceCents, exists: snapshot.recipes.some((recipe) => recipe.catalogItemId === id) })),
  }
}
