import { parseDraft, type Draft } from '@/lib/workspace/recipeLab'
import { WorkspaceValidationError } from '@/lib/workspace/errors'

// Sample drafts only. The demo never sends notes or photos to a model.
const CINNAMON: Draft = {
  yieldQuantity: 24,
  method: 'Mix the dough, roll with cinnamon sugar, bake until golden and ice while warm. Test one tray before you sell.',
  ingredients: [
    { name: 'Bread flour', unit: 'kg', quantity: 3 },
    { name: 'Butter', unit: 'kg', quantity: 1 },
    { name: 'Sugar', unit: 'kg', quantity: 1 },
    { name: 'Eggs', unit: 'each', quantity: 6 },
  ],
}

const SOURDOUGH: Draft = {
  yieldQuantity: 20,
  method: 'Mix the evening before. Shape in the morning, bake until the crust is deep brown and the loaf sounds hollow.',
  ingredients: [{ name: 'Bread flour', unit: 'kg', quantity: 10 }],
}

const CAKE: Draft = {
  yieldQuantity: 1,
  method: 'Bake two layers, chill, then fill and finish. Write the message once the icing is firm.',
  ingredients: [
    { name: 'Bread flour', unit: 'kg', quantity: 1 },
    { name: 'Butter', unit: 'kg', quantity: 1 },
    { name: 'Sugar', unit: 'kg', quantity: 1 },
    { name: 'Eggs', unit: 'each', quantity: 8 },
  ],
}

function pick(notes: string): Draft {
  const text = notes.toLowerCase()
  if (/\bsourdough|\bloaf|\bbread\b/.test(text)) return SOURDOUGH
  if (/\bcake|\bbirthday|\bcelebration\b/.test(text)) return CAKE
  return CINNAMON
}

export function demoRecipeDraft(body: Record<string, unknown>): Draft {
  const notes = typeof body.notes === 'string' ? body.notes.trim() : ''
  if (!notes || notes.length > 3000) throw new WorkspaceValidationError(['Write a baking idea or notes to draft from.'])
  if (body.current != null) {
    const current = parseDraft(body.current)
    if (!current) throw new WorkspaceValidationError(['Check the recipe quantities and method before revising.'])
    const next = /(\d+)\s*(?:instead|units|rolls|loaves|cookies)?/i.exec(notes)
    const yieldQuantity = next ? Math.min(10000, Math.max(1, Number(next[1]))) : current.yieldQuantity
    const method = `${current.method} Revised in this demo from the sample draft.`.slice(0, 500)
    return { ...current, yieldQuantity, method }
  }
  return pick(notes)
}
