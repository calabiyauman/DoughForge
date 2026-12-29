import { publicIdeas, seasonalIdeas } from '@/lib/trends/publicIdeas'
import { addCatalogItem, addIngredient, saveRecipe } from '@/lib/workspace/service'
import { parseCatalogItemInput, parseIngredientInput, parseRecipeInput } from '@/lib/workspace/validation'
import { IMAGE_SHAPES, inUnit, PLAN_UNITS, pricePlan, savedIngredient, type Area, type ProductPlan } from './creative'
import { choice, integer, invalid, label, lines, nullable, object, own, read, text, write, type Scope, type Tool } from './domain'

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`
const outside = (tool: Tool): Tool => ({ ...tool, creative: true })

function services({ creative, turn }: Scope) {
  if (!creative || !turn) invalid('This isn’t available right now.')
  return { creative, turn }
}

async function areaOf({ store, bakeryId, bakery }: Scope): Promise<Area> {
  const [place] = own(bakeryId, await store.listLocations(bakeryId))
  const safe = (value = '') => label(value) === '[redacted]' ? '' : value
  return { city: safe(place?.city), region: safe(place?.region), timezone: bakery.timezone }
}

async function attempt<T>(work: () => Promise<T>, failure: string): Promise<T> {
  try {
    return await work()
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw error
    invalid(failure)
  }
}

function shown(plan: ProductPlan) {
  return {
    product: plan.name, description: plan.description, area: plan.area,
    recipe: {
      source: plan.recipeFrom === 'owner' ? 'The owner’s recipe' : plan.recipeFrom === 'web' ? 'Based on recipes found online' : 'Estimated from typical recipes',
      makes: plan.yieldQuantity,
      ingredients: plan.ingredients.map(line => ({
        name: line.name, amount: `${line.quantity} ${line.unit}`, batchCostCents: line.costCents,
        costSource: line.costFrom === 'inventory' ? 'Your saved ingredient cost' : 'Estimated local price',
      })),
      method: plan.method,
    },
    costs: {
      ingredientsPerBatchCents: plan.batchCostCents, packagingEachCents: plan.packagingCents, costEachCents: plan.costCents,
    },
    localPrices: {
      lowCents: plan.localLowCents, highCents: plan.localHighCents,
      source: plan.localPricesFrom === 'web' ? 'Prices found online' : 'Typical prices',
    },
    suggestedPriceCents: plan.priceCents,
    leftAfterProductCostCents: plan.priceCents - plan.costCents,
    next: 'Show this breakdown and ask the owner what to change. Save only after they agree in a later message.',
  }
}

export const creativeTools = {
  get_public_trends: outside(read(
    'What is popular right now from public sources: Wikipedia reading, bakery posts and public social conversation, plus upcoming seasonal items and this bakery’s specialties. Use this to suggest what to make or promote, especially when there are no sales or products yet.',
    ['read-bakery'], {},
    async ctx => {
      const { creative } = services(ctx)
      const [payload, chosen, catalog] = await Promise.all([
        creative.trends(), creative.specialties(ctx.bakeryId).catch(() => ({ specialties: [], topics: [] })),
        ctx.store.listCatalog(ctx.bakeryId),
      ])
      const have = new Set(own(ctx.bakeryId, catalog).map(row => row.name.toLowerCase()))
      const ideas = payload ? publicIdeas(payload) : []
      const followed = new Set(chosen.topics.map(topic => topic.toLowerCase()))
      const ordered = [...ideas.filter(idea => followed.has(idea.name.toLowerCase()) || followed.has(idea.category.toLowerCase())),
        ...ideas.filter(idea => !followed.has(idea.name.toLowerCase()) && !followed.has(idea.category.toLowerCase()))]
      return {
        source: payload ? 'Public interest from Wikipedia, Mastodon and Bluesky. This is public attention, not local sales.' : 'Live public readings are unavailable right now. Seasonal ideas follow.',
        through: payload?.viewsEnd ?? null,
        specialties: chosen.specialties.slice(0, 12).map(label),
        popular: ordered.slice(0, 8).map(idea => ({
          name: idea.name, category: idea.category, why: idea.reason, alreadySold: have.has(idea.name.toLowerCase()),
        })),
        seasonal: seasonalIdeas(new Date()).slice(0, 6),
      }
    },
  )),

  plan_product: outside(read(
    'Work out a new product: find a recipe online or use the owner’s, estimate ingredient costs and local selling prices, and compute the cost and a suggested price. Give the owner’s recipe or requested changes in ownerRecipe, or null. Call again to revise.',
    ['read-catalog', 'write-catalog'], { product: text(80), ownerRecipe: nullable(text(1500, true)) },
    async (ctx, { product, ownerRecipe }) => {
      const { creative, turn } = services(ctx)
      if (turn.searches >= 2) invalid('Enough research for this message. Answer with what you have.')
      turn.searches++
      const area = await areaOf(ctx)
      const previous = turn.plan && turn.plan.name.toLowerCase() === product.toLowerCase() ? turn.plan : null
      const recipe = ownerRecipe && previous
        ? `Current plan: makes ${previous.yieldQuantity}; ${previous.ingredients.map(line => `${line.quantity} ${line.unit} ${line.name}`).join(', ')}. Changes: ${ownerRecipe}`
        : ownerRecipe
      const { research, usage } = await attempt(() => creative.research({ product, ownerRecipe: recipe, area }, turn.signal),
        'Research isn’t available right now. Ask the owner for the recipe and prices.')
      await turn.charge(usage)
      const inventory = own(ctx.bakeryId, await ctx.store.listIngredients(ctx.bakeryId))
      turn.plan = pricePlan(product, research, inventory, area, ownerRecipe !== null)
      turn.planned = true
      return shown(turn.plan)
    },
  )),

  search_web: outside(read(
    'Look up public information on the web for a bakery question, such as local events, competitor prices, ingredient prices, food rules or marketing ideas. Never include customer names or private details.',
    ['read-bakery'], { question: text(300) },
    async (ctx, { question }) => {
      const { creative, turn } = services(ctx)
      if (turn.searches >= 2) invalid('Enough research for this message. Answer with what you have.')
      turn.searches++
      const area = await areaOf(ctx)
      const result = await attempt(() => creative.search(question, area, turn.signal), 'Web search isn’t available right now.')
      await turn.charge(result.usage)
      if (!result.findings) invalid('Nothing useful was found. Try a different question.')
      return { source: result.searched ? 'Public web results' : 'General knowledge; web search was unavailable', findings: result.findings }
    },
  )),

  generate_image: outside(read(
    'Create an image the user asks for, such as a product photo, social post graphic, flyer, menu or logo idea. Describe it in detail. The image appears below the chat.',
    ['add-photos'], { description: text(800, true), caption: text(100), shape: choice(IMAGE_SHAPES) },
    async (ctx, { description, caption, shape }) => {
      const { creative, turn } = services(ctx)
      const { image, usage } = await attempt(() => creative.image(description, shape, turn.signal), 'The image couldn’t be created. Try a different description.')
      await turn.charge(usage)
      turn.image = { ...image, caption }
      return { created: true }
    },
  )),

  propose_planned_product: write(
    'Save the product planned earlier in this chat, with its recipe and any new ingredients. Call this when the owner agrees with the plan. Null keeps the planned value.',
    ['read-catalog', 'write-catalog', 'read-inventory', 'write-inventory'],
    {
      name: text(80), description: nullable(text(300, true)), category: nullable(text(60)),
      priceCents: integer(1), costCents: integer(1), dailyCapacity: integer(0, 10000), leadTimeHours: nullable(integer(0, 168)),
      yieldQuantity: integer(1, 10000), method: nullable(text(500, true)),
      ingredients: lines(object({ name: text(80), quantity: integer(1), unit: choice(PLAN_UNITS) }), 20),
    },
    async ({ store, actor, bakery, bakeryId }, args) => {
      const input = parseCatalogItemInput({
        name: args.name, description: args.description ?? '', category: args.category ?? '', priceCents: args.priceCents, costCents: args.costCents,
        dailyCapacity: args.dailyCapacity, leadTimeHours: args.leadTimeHours ?? bakery.defaultLeadTimeHours, listedOnShop: false, fulfillment: 'both',
      })
      const catalog = own(bakeryId, await store.listCatalog(bakeryId))
      if (catalog.some(row => row.name.trim().toLowerCase() === input.name.toLowerCase())) invalid('A product with this name already exists.')
      const inventory = own(bakeryId, await store.listIngredients(bakeryId))
      const seen = new Set<string>()
      const recipe = args.ingredients.map(line => {
        const id = line.name.toLowerCase()
        if (seen.has(id)) invalid('List each ingredient once.')
        seen.add(id)
        const saved = savedIngredient(inventory, line.name)
        if (!saved) return { name: line.name, quantity: line.quantity, unit: line.unit, saved: null }
        const quantity = inUnit(line.quantity, line.unit, saved.unit)
        if (quantity === null) invalid(`${label(saved.name)} is stored in ${saved.unit}. Give its amount in a matching unit.`)
        return { name: saved.name, quantity, unit: saved.unit, saved }
      })
      const added = recipe.filter(line => !line.saved)
      return {
        preview: [
          `Add product ${JSON.stringify(input.name)}: price ${money(input.priceCents)}, cost ${money(args.costCents)}, ${input.dailyCapacity ? `up to ${input.dailyCapacity} a day` : 'no daily limit'}, ${input.leadTimeHours} hours’ notice.`,
          ...(input.description ? [`Description: ${input.description}`] : []),
          `Recipe makes ${args.yieldQuantity}:`,
          ...recipe.map(line => `${line.quantity} ${line.unit} ${label(line.name)}`),
          ...(added.length ? [`New ingredients, with none on hand yet: ${added.map(line => line.name).join(', ')}.`] : []),
          'It won’t be on your public shop until you turn that on.',
        ].join('\n'),
        summary: `Add product ${JSON.stringify(label(input.name))} with its recipe`,
        version: recipe.map(line => line.saved ? [line.saved.id, line.saved.unit] : null),
        apply: async () => {
          const item = await addCatalogItem(store, actor, input, bakeryId)
          const ingredients = []
          for (const line of recipe) {
            const ingredient = line.saved ?? await addIngredient(store, actor, parseIngredientInput({ name: line.name, unit: line.unit, onHandQuantity: 0, costPerUnitCents: null }), bakeryId)
            ingredients.push({ ingredientId: ingredient.id, quantity: line.quantity })
          }
          await saveRecipe(store, actor, parseRecipeInput({ catalogItemId: item.id, yieldQuantity: args.yieldQuantity, notes: args.method ?? '', ingredients }), bakeryId, { createOnly: true })
        },
      }
    },
  ),
}

// Fills a planned product from the plan kept in the chat.
export function plannedArgs(plan: ProductPlan, given: Record<string, unknown>) {
  const pick = (field: string, fallback: unknown) => given[field] ?? fallback
  return {
    name: plan.name, description: plan.description || null, category: plan.category || null,
    priceCents: pick('priceCents', plan.priceCents), costCents: pick('costCents', plan.costCents),
    dailyCapacity: pick('dailyCapacity', 0), leadTimeHours: pick('leadTimeHours', null),
    yieldQuantity: plan.yieldQuantity, method: plan.method || null,
    ingredients: plan.ingredients.map(({ name, quantity, unit }) => ({ name, quantity, unit })),
  }
}

export const plannedOverrides = object({
  priceCents: nullable(integer(1)), costCents: nullable(integer(1)), dailyCapacity: nullable(integer(0, 10000)), leadTimeHours: nullable(integer(0, 168)),
})
