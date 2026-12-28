import { parseDraft, type Draft } from '@/lib/workspace/recipeLab'

const HOUR = 60 * 60_000
const hits = new Map<string, number[]>()

// Per warm server. Enough for someone trying the demo, not for a script.
export function allowDemoAi(key: string, now = Date.now(), limit = 30) {
  const recent = (hits.get(key) ?? []).filter((at) => now - at < HOUR)
  if (recent.length >= limit) {
    hits.set(key, recent)
    return false
  }
  recent.push(now)
  hits.set(key, recent)
  return true
}

export function demoVisitor(request: Request) {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return forwarded || request.headers.get('x-real-ip')?.trim() || 'unknown'
}

export function readDemoQuestion(body: unknown) {
  if (!body || typeof body !== 'object') return null
  const { question, brief, history } = body as { question?: unknown; brief?: unknown; history?: unknown }
  if (typeof question !== 'string' || !question.trim() || question.length > 500) return null
  if (typeof brief !== 'string' || !brief.trim() || brief.length > 6000) return null
  const turns = Array.isArray(history) ? history.slice(-6) : []
  const clean: { question: string; reply: string }[] = []
  for (const turn of turns) {
    if (!turn || typeof turn !== 'object') return null
    const { question: asked, reply } = turn as { question?: unknown; reply?: unknown }
    if (typeof asked !== 'string' || typeof reply !== 'string' || asked.length > 500 || reply.length > 1200) return null
    clean.push({ question: asked, reply })
  }
  return { question: question.trim(), brief: brief.trim(), history: clean }
}

export function readDemoRecipe(body: unknown) {
  if (!body || typeof body !== 'object') return null
  const { notes, current } = body as { notes?: unknown; current?: unknown }
  if (typeof notes !== 'string' || !notes.trim() || notes.length > 3000) return null
  if (current == null) return { notes: notes.trim(), current: null as Draft | null }
  const draft = parseDraft(current)
  return draft ? { notes: notes.trim(), current: draft } : null
}

export function recipeReply(draft: Draft, revising: boolean) {
  const lines = draft.ingredients.map(({ quantity, unit, name }) => `${quantity} ${unit} ${name}`).join(', ')
  return `${revising ? 'Updated' : 'Here’s a test recipe'} for ${draft.yieldQuantity}: ${lines}. ${draft.method} Check it in the kitchen, then enter what you pay for each ingredient.`
}
