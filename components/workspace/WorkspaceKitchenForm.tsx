'use client'

import { FormEvent, useMemo, useState } from 'react'
import { INGREDIENT_UNITS, type CatalogItem, type Ingredient, type IngredientUnit, type InventoryEvent, type Recipe } from '@/lib/workspace/types'

function emptyIngredientDraft() {
  return {
    name: '',
    unit: 'g' as IngredientUnit,
    onHandQuantity: '0',
    cost: '',
  }
}

export function WorkspaceKitchenForm({
  catalog,
  ingredients: initialIngredients,
  recipes: initialRecipes,
  events: initialEvents,
  canWrite,
  today,
}: {
  catalog: CatalogItem[]
  ingredients: Ingredient[]
  recipes: Recipe[]
  events: InventoryEvent[]
  canWrite: boolean
  today: string
}) {
  const [ingredients, setIngredients] = useState(initialIngredients)
  const [recipes, setRecipes] = useState(initialRecipes)
  const [events, setEvents] = useState(initialEvents)
  const [ingredientDraft, setIngredientDraft] = useState(emptyIngredientDraft)
  const [editingId, setEditingId] = useState('')
  const [catalogItemId, setCatalogItemId] = useState(catalog[0]?.id ?? '')
  const [yieldQuantity, setYieldQuantity] = useState('1')
  const [recipeNotes, setRecipeNotes] = useState('')
  const [recipeLines, setRecipeLines] = useState([{ ingredientId: initialIngredients[0]?.id ?? '', quantity: '1' }])
  const [stockIngredientId, setStockIngredientId] = useState(initialIngredients[0]?.id ?? '')
  const [stockQuantity, setStockQuantity] = useState('1')
  const [stockCost, setStockCost] = useState('')
  const [stockDate, setStockDate] = useState(today)
  const [stockNote, setStockNote] = useState('')
  const [wasteIngredientId, setWasteIngredientId] = useState(initialIngredients[0]?.id ?? '')
  const [wasteQuantity, setWasteQuantity] = useState('1')
  const [wasteDate, setWasteDate] = useState(today)
  const [wasteNote, setWasteNote] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  const selectedRecipe = useMemo(
    () => recipes.find((recipe) => recipe.catalogItemId === catalogItemId),
    [recipes, catalogItemId]
  )

  function loadRecipe(nextCatalogItemId: string) {
    setCatalogItemId(nextCatalogItemId)
    const recipe = recipes.find((entry) => entry.catalogItemId === nextCatalogItemId)
    if (recipe) {
      setYieldQuantity(String(recipe.yieldQuantity))
      setRecipeNotes(recipe.notes)
      setRecipeLines(recipe.ingredients.map((line) => ({ ingredientId: line.ingredientId, quantity: String(line.quantity) })))
      return
    }
    setYieldQuantity('1')
    setRecipeNotes('')
    setRecipeLines([{ ingredientId: ingredients[0]?.id ?? '', quantity: '1' }])
  }

  async function saveIngredient(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    const body = {
      name: ingredientDraft.name,
      unit: ingredientDraft.unit,
      onHandQuantity: Number(ingredientDraft.onHandQuantity),
      costPerUnitCents: ingredientDraft.cost.trim() === '' ? null : Math.round(Number(ingredientDraft.cost) * 100),
    }
    const response = await fetch(editingId ? `/api/workspace/ingredients/${editingId}` : '/api/workspace/ingredients', {
      method: editingId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const payload = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(payload.error || 'Could not save the ingredient.')
      return
    }
    setIngredients((current) => {
      const next = editingId
        ? current.map((item) => item.id === editingId ? payload.ingredient : item)
        : [...current, payload.ingredient]
      return next.sort((left, right) => left.name.localeCompare(right.name))
    })
    if (!stockIngredientId) setStockIngredientId(payload.ingredient.id)
    if (!wasteIngredientId) setWasteIngredientId(payload.ingredient.id)
    setEditingId('')
    setIngredientDraft(emptyIngredientDraft())
  }

  async function saveRecipe(event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    const response = await fetch('/api/workspace/recipes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        catalogItemId,
        yieldQuantity: Number(yieldQuantity),
        notes: recipeNotes,
        ingredients: recipeLines.map((line) => ({ ingredientId: line.ingredientId, quantity: Number(line.quantity) })),
      }),
    })
    const payload = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(payload.error || 'Could not save the recipe.')
      return
    }
    setRecipes((current) => {
      const next = current.some((recipe) => recipe.id === payload.recipe.id)
        ? current.map((recipe) => recipe.id === payload.recipe.id ? payload.recipe : recipe)
        : [...current, payload.recipe]
      return next.sort((left, right) => left.catalogItemName.localeCompare(right.catalogItemName))
    })
  }

  async function recordStock(kind: 'purchase' | 'waste', event: FormEvent) {
    event.preventDefault()
    setPending(true)
    setError('')
    const response = await fetch(`/api/workspace/inventory/${kind}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(kind === 'purchase'
        ? {
          ingredientId: stockIngredientId,
          quantity: Number(stockQuantity),
          costCents: stockCost.trim() === '' ? null : Math.round(Number(stockCost) * 100),
          occurredOn: stockDate,
          note: stockNote,
        }
        : {
          ingredientId: wasteIngredientId,
          quantity: Number(wasteQuantity),
          occurredOn: wasteDate,
          note: wasteNote,
        }),
    })
    const payload = await response.json()
    setPending(false)
    if (!response.ok) {
      setError(payload.error || `Could not record the ${kind}.`)
      return
    }
    setIngredients((current) => current
      .map((item) => item.id === payload.ingredient.id ? payload.ingredient : item)
      .sort((left, right) => left.name.localeCompare(right.name)))
    setEvents((current) => [payload.event, ...current])
    if (kind === 'purchase') {
      setStockQuantity('1')
      setStockCost('')
      setStockNote('')
    } else {
      setWasteQuantity('1')
      setWasteNote('')
    }
  }

  return (
    <div className="kitchen">
      {error ? <p className="error">{error}</p> : null}
      {canWrite ? null : <p className="muted">Your role can view inventory. Owners and managers edit ingredients, recipes, purchases, and waste.</p>}
      {canWrite ? (
        <form onSubmit={saveIngredient}>
          <h3>{editingId ? 'Edit ingredient' : 'Add ingredient'}</h3>
          <label>Ingredient name<input value={ingredientDraft.name} onChange={(event) => setIngredientDraft((current) => ({ ...current, name: event.target.value }))} required /></label>
          <div className="row">
            <label>Unit
              <select value={ingredientDraft.unit} onChange={(event) => setIngredientDraft((current) => ({ ...current, unit: event.target.value as IngredientUnit }))}>
                {INGREDIENT_UNITS.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
              </select>
            </label>
            <label>On hand<input value={ingredientDraft.onHandQuantity} onChange={(event) => setIngredientDraft((current) => ({ ...current, onHandQuantity: event.target.value }))} required /></label>
          </div>
          <label>Cost per unit<input value={ingredientDraft.cost} onChange={(event) => setIngredientDraft((current) => ({ ...current, cost: event.target.value }))} placeholder="Optional" /></label>
          <div className="row">
            <button type="submit" disabled={pending}>{pending ? 'Saving…' : editingId ? 'Update ingredient' : 'Save ingredient'}</button>
            {editingId ? <button type="button" className="secondary" onClick={() => { setEditingId(''); setIngredientDraft(emptyIngredientDraft()) }}>Cancel</button> : null}
          </div>
        </form>
      ) : null}
      {ingredients.length === 0 ? <p className="muted">No ingredients recorded yet.</p> : (
        <ul>
          {ingredients.map((ingredient) => (
            <li key={ingredient.id}>
              <strong>{ingredient.name}</strong> · {ingredient.onHandQuantity} {ingredient.unit}
              {ingredient.costPerUnitCents == null ? '' : ` · $${(ingredient.costPerUnitCents / 100).toFixed(2)} per ${ingredient.unit}`}
              {canWrite ? (
                <>
                  {' · '}
                  <button type="button" className="secondary" onClick={() => {
                    setEditingId(ingredient.id)
                    setIngredientDraft({
                      name: ingredient.name,
                      unit: ingredient.unit,
                      onHandQuantity: String(ingredient.onHandQuantity),
                      cost: ingredient.costPerUnitCents == null ? '' : (ingredient.costPerUnitCents / 100).toFixed(2),
                    })
                  }}>Edit</button>
                </>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {canWrite ? (
        <form onSubmit={saveRecipe}>
          <h3>Recipe</h3>
          <label>Catalog item
            <select value={catalogItemId} onChange={(event) => loadRecipe(event.target.value)} required>
              {catalog.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <label>Yield quantity<input value={yieldQuantity} onChange={(event) => setYieldQuantity(event.target.value)} required /></label>
          {recipeLines.map((line, index) => (
            <div className="row" key={`${line.ingredientId}-${index}`}>
              <label>Ingredient
                <select value={line.ingredientId} onChange={(event) => setRecipeLines((current) => current.map((entry, lineIndex) => lineIndex === index ? { ...entry, ingredientId: event.target.value } : entry))} required>
                  {ingredients.map((ingredient) => <option key={ingredient.id} value={ingredient.id}>{ingredient.name}</option>)}
                </select>
              </label>
              <label>Quantity<input value={line.quantity} onChange={(event) => setRecipeLines((current) => current.map((entry, lineIndex) => lineIndex === index ? { ...entry, quantity: event.target.value } : entry))} required /></label>
            </div>
          ))}
          <button type="button" className="secondary" onClick={() => setRecipeLines((current) => [...current, { ingredientId: ingredients[0]?.id ?? '', quantity: '1' }])}>Add recipe line</button>
          <label>Notes<textarea value={recipeNotes} onChange={(event) => setRecipeNotes(event.target.value)} /></label>
          {selectedRecipe ? <p className="muted">Saving replaces the current recipe for this catalog item.</p> : null}
          <button type="submit" disabled={pending || ingredients.length === 0 || catalog.length === 0}>{pending ? 'Saving…' : 'Save recipe'}</button>
        </form>
      ) : null}
      {recipes.length === 0 ? <p className="muted">No recipes saved yet.</p> : (
        <ul>
          {recipes.map((recipe) => (
            <li key={recipe.id}>
              <strong>{recipe.catalogItemName}</strong> · yields {recipe.yieldQuantity}
              <br />
              <span className="muted">{recipe.ingredients.map((line) => `${line.quantity} ${line.unit} ${line.name}`).join(', ')}</span>
              {recipe.notes ? <><br /><span className="muted">{recipe.notes}</span></> : null}
            </li>
          ))}
        </ul>
      )}
      {canWrite ? (
        <form onSubmit={(event) => recordStock('purchase', event)}>
          <h3>Record a local purchase</h3>
          <label>Ingredient
            <select value={stockIngredientId} onChange={(event) => setStockIngredientId(event.target.value)} required>
              {ingredients.map((ingredient) => <option key={ingredient.id} value={ingredient.id}>{ingredient.name}</option>)}
            </select>
          </label>
          <div className="row">
            <label>Quantity<input value={stockQuantity} onChange={(event) => setStockQuantity(event.target.value)} required /></label>
            <label>Cost<input value={stockCost} onChange={(event) => setStockCost(event.target.value)} placeholder="Optional" /></label>
          </div>
          <label>Date<input type="date" value={stockDate} onChange={(event) => setStockDate(event.target.value)} required /></label>
          <label>Note<input value={stockNote} onChange={(event) => setStockNote(event.target.value)} /></label>
          <button type="submit" disabled={pending || ingredients.length === 0}>{pending ? 'Saving…' : 'Record purchase'}</button>
        </form>
      ) : null}
      {canWrite ? (
        <form onSubmit={(event) => recordStock('waste', event)}>
          <h3>Record waste</h3>
          <label>Ingredient
            <select value={wasteIngredientId} onChange={(event) => setWasteIngredientId(event.target.value)} required>
              {ingredients.map((ingredient) => <option key={ingredient.id} value={ingredient.id}>{ingredient.name}</option>)}
            </select>
          </label>
          <div className="row">
            <label>Quantity<input value={wasteQuantity} onChange={(event) => setWasteQuantity(event.target.value)} required /></label>
            <label>Date<input type="date" value={wasteDate} onChange={(event) => setWasteDate(event.target.value)} required /></label>
          </div>
          <label>Note<input value={wasteNote} onChange={(event) => setWasteNote(event.target.value)} /></label>
          <button type="submit" disabled={pending || ingredients.length === 0}>{pending ? 'Saving…' : 'Record waste'}</button>
        </form>
      ) : null}
      {events.length === 0 ? <p className="muted">No purchases or waste recorded yet.</p> : (
        <ul>
          {events.map((entry) => (
            <li key={entry.id}>
              {entry.kind} · {entry.quantity} {entry.ingredientName} · {entry.occurredOn}
              {entry.costCents == null ? '' : ` · $${(entry.costCents / 100).toFixed(2)}`}
              {entry.note ? <><br /><span className="muted">{entry.note}</span></> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
