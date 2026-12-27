import type {
  Ingredient,
  InventoryEventKind,
  ProductionIngredientNeed,
  ProductionListItem,
  Recipe,
} from '@/lib/workspace/types'

export const STOCK_CHANGED = 'This stock changed or there isn’t enough on hand. Check the current amount.'

export function applyInventoryDelta(onHandQuantity: number, kind: InventoryEventKind, quantity: number): number {
  switch (kind) {
    case 'purchase':
    case 'count_increase':
      return onHandQuantity + quantity
    case 'waste':
    case 'count_decrease':
      return onHandQuantity - quantity
    default: {
      const exhaustive: never = kind
      return exhaustive
    }
  }
}

export function inventoryEventLabel(kind: InventoryEventKind): string {
  switch (kind) {
    case 'purchase': return 'Purchase'
    case 'waste': return 'Waste'
    case 'count_increase': return 'Stock edited, added'
    case 'count_decrease': return 'Stock edited, removed'
    default: {
      const exhaustive: never = kind
      return exhaustive
    }
  }
}

export function scaledRecipeQuantity(recipeQuantity: number, orderQuantity: number, yieldQuantity: number): number {
  if (yieldQuantity <= 0) return recipeQuantity * orderQuantity
  return Math.ceil((recipeQuantity * orderQuantity) / yieldQuantity)
}

export function buildIngredientNeeds(
  items: ProductionListItem[],
  recipes: Recipe[],
  ingredients: Ingredient[]
): { ingredients: ProductionIngredientNeed[]; missingRecipes: string[] } {
  const totals = new Map<string, number>()
  const missingRecipes: string[] = []

  for (const item of items) {
    const recipe = recipes.find((entry) => entry.catalogItemId === item.catalogItemId)
    if (!recipe) {
      missingRecipes.push(item.name)
      continue
    }
    for (const line of recipe.ingredients) {
      const needed = scaledRecipeQuantity(line.quantity, item.quantity, recipe.yieldQuantity)
      totals.set(line.ingredientId, (totals.get(line.ingredientId) ?? 0) + needed)
    }
  }

  const ingredientsNeeded = [...totals.entries()]
    .map(([ingredientId, quantityNeeded]) => {
      const ingredient = ingredients.find((entry) => entry.id === ingredientId)
      const onHandQuantity = ingredient?.onHandQuantity ?? 0
      return {
        ingredientId,
        name: ingredient?.name ?? 'Unknown ingredient',
        unit: ingredient?.unit ?? 'each',
        quantityNeeded,
        onHandQuantity,
        shortfall: Math.max(0, quantityNeeded - onHandQuantity),
      }
    })
    .sort((left, right) => left.name.localeCompare(right.name))

  return {
    ingredients: ingredientsNeeded,
    missingRecipes: [...new Set(missingRecipes)].sort((left, right) => left.localeCompare(right)),
  }
}
