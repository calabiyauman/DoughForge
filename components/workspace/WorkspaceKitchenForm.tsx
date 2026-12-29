'use client'

import { FormEvent, useState } from 'react'
import { useWorkspaceBackend } from '@/components/workspace/backend'
import { FormHeading } from '@/components/workspace/FormHeading'
import { friendlyDate } from '@/lib/workspace/calendarDate'
import { inventoryEventLabel } from '@/lib/workspace/inventory'
import { INGREDIENT_UNITS, type CatalogItem, type Ingredient, type IngredientUnit, type InventoryEvent, type Recipe } from '@/lib/workspace/types'
import { typedCents, typedNumber } from '@/lib/workspace/typedNumber'

// The three kitchen lists. Each opens its form only when it's needed.

type OpenForm = { kind: 'add' } | { kind: 'edit'; ingredient: Ingredient } | { kind: 'purchase' | 'waste'; ingredient: Ingredient }

function useSave() {
  const { request } = useWorkspaceBackend()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function save(url: string, method: 'POST' | 'PATCH', body: object, failure: string) {
    setPending(true)
    setError('')
    const response = await request(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const payload = await response.json()
    setPending(false)
    if (response.ok) return payload
    setError(payload.error || failure)
    return null
  }
  return { save, error, setError, pending }
}

const optionalCents = (dollars: string) => (dollars.trim() === '' ? null : typedCents(dollars))

const STARTER_INGREDIENTS: [string, IngredientUnit][] = [
  ['All-purpose flour', 'g'], ['Granulated sugar', 'g'], ['Brown sugar', 'g'], ['Butter', 'g'], ['Eggs', 'each'],
  ['Milk', 'ml'], ['Salt', 'g'], ['Baking powder', 'g'], ['Vanilla extract', 'ml'], ['Yeast', 'g'],
]

export function KitchenIngredients({ ingredients: initial, canWrite, canRecordWaste, today }: {
  ingredients: Ingredient[]; canWrite: boolean; canRecordWaste: boolean; today: string
}) {
  const [ingredients, setIngredients] = useState(initial)
  const [open, setOpen] = useState<OpenForm | null>(null)
  const [saved, setSaved] = useState('')
  const starter = useSave()

  async function addStarters() {
    const added: Ingredient[] = []
    for (const [name, unit] of STARTER_INGREDIENTS) {
      const payload = await starter.save('/api/workspace/ingredients', 'POST', { name, unit, onHandQuantity: 0, costPerUnitCents: null }, 'Could not add the ingredients.')
      if (!payload) break
      added.push(payload.ingredient)
    }
    setIngredients((current) => [...current, ...added].sort((a, b) => a.name.localeCompare(b.name)))
    if (added.length) setSaved(`${added.length} ingredients added. Edit each one to set what you have on hand.`)
  }

  function show(form: OpenForm) {
    setSaved('')
    setOpen(form)
  }

  function done(ingredient: Ingredient, message: string) {
    setIngredients((current) => [...current.filter(({ id }) => id !== ingredient.id), ingredient].sort((a, b) => a.name.localeCompare(b.name)))
    setSaved(message)
    setOpen(null)
  }

  function form(current: OpenForm) {
    const shared = { today, onDone: done, onCancel: () => setOpen(null) }
    switch (current.kind) {
      case 'add': return <IngredientForm {...shared} />
      case 'edit': return <IngredientForm {...shared} ingredient={current.ingredient} />
      case 'purchase':
      case 'waste': return <StockForm {...shared} kind={current.kind} ingredient={current.ingredient} />
      default: {
        const exhaustive: never = current
        return exhaustive
      }
    }
  }

  return (
    <div>
      <div className="toolbar">
        <p role="status" className={saved ? 'ok' : 'muted'}>{saved || (ingredients.length ? `${ingredients.length} ${ingredients.length === 1 ? 'ingredient' : 'ingredients'}` : '')}</p>
        {canWrite && open?.kind !== 'add' ? <button type="button" onClick={() => show({ kind: 'add' })}>Add an ingredient</button> : null}
      </div>
      {open?.kind === 'add' ? form(open) : null}
      {ingredients.length === 0 && !open ? (
        <div className="empty-state">
          <h2>No ingredients yet</h2>
          <p>{canWrite ? 'Add what you keep in stock, such as flour or butter. Then you can record deliveries and waste, and see what your orders will use.' : 'They’ll show up here once an owner or manager adds them.'}</p>
          {canWrite ? <button type="button" className="secondary" disabled={starter.pending} onClick={() => void addStarters()}>{starter.pending ? 'Adding…' : 'Start with common baking ingredients'}</button> : null}
          {starter.error ? <p className="error" role="alert">{starter.error}</p> : null}
        </div>
      ) : null}
      <ul className="rows">
        {ingredients.map((ingredient) => {
          const { id, name, unit, onHandQuantity, costPerUnitCents } = ingredient
          return (
            <li key={id}>
              <div className="entry">
                <div>
                  <strong>{name}</strong> · {onHandQuantity} {unit === 'each' ? '' : `${unit} `}on hand
                  {costPerUnitCents == null ? null : <small>${(costPerUnitCents / 100).toFixed(2)} {unit === 'each' ? 'each' : `per ${unit}`}</small>}
                </div>
                <div className="buttons">
                  {canWrite ? <button type="button" className="secondary" aria-label={`Record a delivery of ${name}`} onClick={() => show({ kind: 'purchase', ingredient })}>Delivery</button> : null}
                  {canRecordWaste ? <button type="button" className="secondary" aria-label={`Record waste of ${name}`} onClick={() => show({ kind: 'waste', ingredient })}>Waste</button> : null}
                  {canWrite ? <button type="button" className="secondary" aria-label={`Edit ${name}`} onClick={() => show({ kind: 'edit', ingredient })}>Edit</button> : null}
                </div>
              </div>
              {open && open.kind !== 'add' && open.ingredient.id === id ? <div key={open.kind}>{form(open)}</div> : null}
            </li>
          )
        })}
      </ul>
      {canWrite ? null : <p className="muted">Owners and managers add ingredients and record deliveries.</p>}
    </div>
  )
}

type FormProps = { today: string; onDone: (ingredient: Ingredient, message: string) => void; onCancel: () => void }

function IngredientForm({ ingredient, onDone, onCancel }: FormProps & { ingredient?: Ingredient }) {
  const { save, error, pending } = useSave()
  const [name, setName] = useState(ingredient?.name ?? '')
  const [unit, setUnit] = useState<IngredientUnit>(ingredient?.unit ?? 'g')
  const [onHand, setOnHand] = useState(String(ingredient?.onHandQuantity ?? 0))
  const [cost, setCost] = useState(ingredient?.costPerUnitCents == null ? '' : (ingredient.costPerUnitCents / 100).toFixed(2))
  const [stockReason, setStockReason] = useState('')

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const payload = await save(ingredient ? `/api/workspace/ingredients/${ingredient.id}` : '/api/workspace/ingredients', ingredient ? 'PATCH' : 'POST', {
      name, unit, onHandQuantity: typedNumber(onHand), costPerUnitCents: optionalCents(cost),
      ...(ingredient && { previousOnHandQuantity: ingredient.onHandQuantity, stockReason }),
    }, 'Could not save the ingredient.')
    if (payload) onDone(payload.ingredient, `${payload.ingredient.name} saved.`)
  }

  return (
    <form onSubmit={onSubmit}>
      <FormHeading>{ingredient ? `Edit ${ingredient.name}` : 'Add an ingredient'}</FormHeading>
      <label>Name<input value={name} onChange={(event) => setName(event.target.value)} required /></label>
      <div className="row">
        <label>Measured in
          <select value={unit} onChange={(event) => setUnit(event.target.value as IngredientUnit)}>
            {INGREDIENT_UNITS.map((value) => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <label>Amount on hand<input value={onHand} inputMode="decimal" onChange={(event) => setOnHand(event.target.value)} required /></label>
      </div>
      {ingredient && Number(onHand) !== ingredient.onHandQuantity ? (
        <label>Reason for the change<input value={stockReason} maxLength={160} onChange={(event) => setStockReason(event.target.value)} placeholder="Count correction" /></label>
      ) : null}
      <label>Cost in dollars per {unit}<input value={cost} inputMode="decimal" onChange={(event) => setCost(event.target.value)} placeholder="Optional" /></label>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <div className="buttons">
        <button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save ingredient'}</button>
        <button type="button" className="secondary" disabled={pending} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}

function StockForm({ kind, ingredient, today, onDone, onCancel }: FormProps & { kind: 'purchase' | 'waste'; ingredient: Ingredient }) {
  const { save, error, pending } = useSave()
  const [quantity, setQuantity] = useState('')
  const [cost, setCost] = useState('')
  const [date, setDate] = useState(today)
  const [note, setNote] = useState('')
  const delivery = kind === 'purchase'

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const payload = await save(`/api/workspace/inventory/${kind}`, 'POST', {
      ingredientId: ingredient.id, quantity: typedNumber(quantity), occurredOn: date, note,
      ...(delivery && { costCents: optionalCents(cost) }),
    }, `Could not record the ${delivery ? 'delivery' : 'waste'}.`)
    if (payload) onDone(payload.ingredient, `${delivery ? 'Delivery' : 'Waste'} recorded. ${payload.ingredient.onHandQuantity} ${payload.ingredient.unit} of ${payload.ingredient.name} on hand.`)
  }

  return (
    <form onSubmit={onSubmit}>
      <FormHeading>{delivery ? `Delivery of ${ingredient.name}` : `Wasted ${ingredient.name}`}</FormHeading>
      <div className="row">
        <label>How much, in {ingredient.unit}<input value={quantity} inputMode="decimal" onChange={(event) => setQuantity(event.target.value)} required /></label>
        <label>Date<input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></label>
      </div>
      {delivery ? <label>Total cost in dollars<input value={cost} inputMode="decimal" onChange={(event) => setCost(event.target.value)} placeholder="Optional" /></label> : null}
      <label>Note<input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional" /></label>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <div className="buttons">
        <button type="submit" disabled={pending}>{pending ? 'Saving…' : delivery ? 'Record delivery' : 'Record waste'}</button>
        <button type="button" className="secondary" disabled={pending} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}

const NEW = 'new'
type RecipeLine = { ingredientId: string; quantity: string; name: string; unit: IngredientUnit }

export function KitchenRecipes({ catalog: initialCatalog, ingredients: initialIngredients, recipes: initial, canWrite }: {
  catalog: CatalogItem[]; ingredients: Ingredient[]; recipes: Recipe[]; canWrite: boolean
}) {
  const { save, error, setError, pending } = useSave()
  const [catalog, setCatalog] = useState(initialCatalog)
  const [ingredients, setIngredients] = useState(initialIngredients)
  const [recipes, setRecipes] = useState(initial)
  const [open, setOpen] = useState(false)
  const [saved, setSaved] = useState('')
  const [catalogItemId, setCatalogItemId] = useState('')
  const [productName, setProductName] = useState('')
  const [productPrice, setProductPrice] = useState('')
  const [yieldQuantity, setYieldQuantity] = useState('1')
  const [notes, setNotes] = useState('')
  const [lines, setLines] = useState<RecipeLine[]>([])
  const existing = recipes.find((recipe) => recipe.catalogItemId === catalogItemId)
  const blank = (): RecipeLine => ({ ingredientId: ingredients[0]?.id ?? NEW, quantity: '', name: '', unit: 'g' })

  // Loads the product's recipe if it has one, because saving replaces it.
  function choose(id: string) {
    const recipe = recipes.find((entry) => entry.catalogItemId === id)
    setCatalogItemId(id)
    setYieldQuantity(String(recipe?.yieldQuantity ?? 1))
    setNotes(recipe?.notes ?? '')
    setLines(recipe?.ingredients.map((line) => ({ ingredientId: line.ingredientId, quantity: String(line.quantity), name: '', unit: 'g' as IngredientUnit })) ?? [blank()])
  }

  function show(id: string) {
    setSaved('')
    setError('')
    setProductName('')
    setProductPrice('')
    choose(id)
    setOpen(true)
  }

  function changeLine(index: number, change: Partial<RecipeLine>) {
    setLines((current) => current.map((line, at) => at === index ? { ...line, ...change } : line))
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const amounts = [yieldQuantity, ...lines.map((line) => line.quantity)].map(typedNumber)
    if (amounts.some((amount) => typeof amount !== 'number' || amount <= 0)) {
      setError('Enter an amount above zero for how many this makes and for each ingredient.')
      return
    }
    let productId = catalogItemId
    if (productId === NEW) {
      const created = await save('/api/workspace/catalog', 'POST', {
        name: productName, priceCents: typedCents(productPrice), costCents: null, dailyCapacity: 12, leadTimeHours: 24,
        category: 'Bakery', fulfillment: 'both', listedOnShop: false, seasonal: false, ctaLabel: 'Add to request',
      }, 'Could not add the product.')
      if (!created) return
      productId = created.item.id
      setCatalog((current) => [...current, created.item].sort((a, b) => a.name.localeCompare(b.name)))
      setCatalogItemId(productId)
    }
    const known = [...ingredients]
    const resolved: RecipeLine[] = []
    for (const line of lines) {
      if (line.ingredientId !== NEW) { resolved.push(line); continue }
      const name = line.name.trim()
      let ingredient = known.find((entry) => entry.name.toLowerCase() === name.toLowerCase() && entry.unit === line.unit)
      if (!ingredient) {
        const created = await save('/api/workspace/ingredients', 'POST', { name, unit: line.unit, onHandQuantity: 0, costPerUnitCents: null }, 'Could not add the ingredient.')
        if (!created) {
          setLines([...resolved, ...lines.slice(resolved.length)])
          return
        }
        const added: Ingredient = created.ingredient
        ingredient = added
        known.push(added)
        setIngredients((current) => [...current, added].sort((a, b) => a.name.localeCompare(b.name)))
      }
      resolved.push({ ...line, ingredientId: ingredient.id })
    }
    setLines(resolved)
    const payload = await save('/api/workspace/recipes', 'POST', {
      catalogItemId: productId, yieldQuantity: typedNumber(yieldQuantity), notes,
      ingredients: resolved.map((line) => ({ ingredientId: line.ingredientId, quantity: typedNumber(line.quantity) })),
    }, 'Could not save the recipe.')
    if (!payload) return
    setRecipes((current) => [...current.filter(({ id }) => id !== payload.recipe.id), payload.recipe].sort((a, b) => a.catalogItemName.localeCompare(b.catalogItemName)))
    setSaved(`Recipe for ${payload.recipe.catalogItemName} saved.`)
    setOpen(false)
  }

  if (open) {
    return (
      <form onSubmit={onSubmit}>
        <FormHeading>{existing ? `Recipe for ${existing.catalogItemName}` : 'Add a recipe'}</FormHeading>
        <div className="row">
          <label>Product
            <select value={catalogItemId} onChange={(event) => choose(event.target.value)} required>
              {catalog.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              <option value={NEW}>A new product</option>
            </select>
          </label>
          <label>How many this makes<input value={yieldQuantity} inputMode="decimal" onChange={(event) => setYieldQuantity(event.target.value)} required /></label>
        </div>
        {catalogItemId === NEW ? (
          <div className="row">
            <label>Product name<input value={productName} maxLength={80} onChange={(event) => setProductName(event.target.value)} required /></label>
            <label>Price in dollars<input value={productPrice} inputMode="decimal" onChange={(event) => setProductPrice(event.target.value)} required /></label>
          </div>
        ) : null}
        {lines.map((line, index) => (
          <div key={index}>
            <div className="row">
              {ingredients.length ? (
                <label>Ingredient
                  <select value={line.ingredientId} onChange={(event) => changeLine(index, { ingredientId: event.target.value })} required>
                    {ingredients.map((ingredient) => <option key={ingredient.id} value={ingredient.id}>{ingredient.name}</option>)}
                    <option value={NEW}>A new ingredient</option>
                  </select>
                </label>
              ) : (
                <label>Ingredient<input value={line.name} maxLength={80} placeholder="Flour" onChange={(event) => changeLine(index, { name: event.target.value })} required /></label>
              )}
              <label>Amount, in {line.ingredientId === NEW ? line.unit : ingredients.find(({ id }) => id === line.ingredientId)?.unit ?? 'its unit'}<input value={line.quantity} inputMode="decimal" onChange={(event) => changeLine(index, { quantity: event.target.value })} required /></label>
            </div>
            {line.ingredientId === NEW ? (
              <div className="row">
                {ingredients.length ? <label>New ingredient<input value={line.name} maxLength={80} placeholder="Flour" onChange={(event) => changeLine(index, { name: event.target.value })} required /></label> : null}
                <label>Measured in
                  <select value={line.unit} onChange={(event) => changeLine(index, { unit: event.target.value as IngredientUnit })}>
                    {INGREDIENT_UNITS.map((value) => <option key={value} value={value}>{value}</option>)}
                  </select>
                </label>
              </div>
            ) : null}
          </div>
        ))}
        <div className="buttons">
          <button type="button" className="secondary" onClick={() => setLines((current) => [...current, blank()])}>Add another ingredient</button>
          {lines.length > 1 ? <button type="button" className="secondary" onClick={() => setLines((current) => current.slice(0, -1))}>Remove the last one</button> : null}
        </div>
        <label>Notes<textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Optional" /></label>
        {existing ? <p className="muted">Saving replaces the recipe this product has now.</p> : null}
        {error ? <p className="error" role="alert">{error}</p> : null}
        <div className="buttons">
          <button type="submit" disabled={pending}>{pending ? 'Saving…' : 'Save recipe'}</button>
          <button type="button" className="secondary" disabled={pending} onClick={() => setOpen(false)}>Cancel</button>
        </div>
      </form>
    )
  }

  const next = catalog.find((item) => !recipes.some((recipe) => recipe.catalogItemId === item.id)) ?? catalog[0]
  return (
    <div>
      <div className="toolbar">
        <p role="status" className={saved ? 'ok' : 'muted'}>{saved || (recipes.length ? `${recipes.length} ${recipes.length === 1 ? 'recipe' : 'recipes'}` : '')}</p>
        {canWrite ? <button type="button" onClick={() => show(next?.id ?? NEW)}>Add a recipe</button> : null}
      </div>
      {recipes.length === 0 ? (
        <div className="empty-state">
          <h2>No recipes yet</h2>
          <p>A recipe tells us what each product uses, so we can work out the ingredients for your orders.{canWrite && (!catalog.length || !ingredients.length) ? ' You can add the product and its ingredients right in the recipe.' : ''}</p>
        </div>
      ) : null}
      <ul className="rows">
        {recipes.map((recipe) => (
          <li key={recipe.id} className="entry">
            <div>
              <strong>{recipe.catalogItemName}</strong> · makes {recipe.yieldQuantity}
              <small>{recipe.ingredients.map((line) => `${line.quantity} ${line.unit} ${line.name}`).join(', ')}</small>
              {recipe.notes ? <small>{recipe.notes}</small> : null}
            </div>
            {canWrite ? <div className="buttons"><button type="button" className="secondary" aria-label={`Edit the recipe for ${recipe.catalogItemName}`} onClick={() => show(recipe.catalogItemId)}>Edit</button></div> : null}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function KitchenHistory({ events }: { events: InventoryEvent[] }) {
  if (!events.length) return <div className="empty-state"><p>Nothing recorded yet. Deliveries, waste and stock corrections will be listed here.</p></div>
  return (
    <ul className="rows">
      {events.map((entry) => (
        <li key={entry.id}>
          <strong>{entry.ingredientName}</strong> · {inventoryEventLabel(entry.kind)} · {entry.quantity}
          <small>{friendlyDate(entry.occurredOn)}{entry.costCents == null ? '' : ` · $${(entry.costCents / 100).toFixed(2)}`}{entry.note ? ` · ${entry.note}` : ''}</small>
        </li>
      ))}
    </ul>
  )
}
