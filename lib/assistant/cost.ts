import { TEXT_MODEL } from '@/lib/openaiModels'
import type { TokenUsage } from './state'

// The one price table. OpenAI's US dollar prices per million tokens, read December 27, 2026.
// Costs from it are our estimate, not OpenAI's bill. Update it when prices or models change.
type Price = { cachedInput: number; cacheWrite: number; output: number }
const PRICES: Record<string, Price | undefined> = {
  // Plain input is $0.10. All input that wasn't read from the cache counts at the higher
  // write price: in live replies on December 27, 2026 nearly all of it was a cache write.
  'gpt-6-luna': { cachedInput: 0.01, cacheWrite: 0.125, output: 0.5 },
}

// A model we can't price can't be kept within a budget, so the assistant stays closed.
export function isPriced(model = TEXT_MODEL): boolean {
  return PRICES[model] !== undefined
}

// Whole billionths of a dollar, so additions stay exact.
export function costNanos({ inputTokens, cachedInputTokens, outputTokens, extraNanos = 0 }: TokenUsage, model = TEXT_MODEL): number {
  const price = PRICES[model]
  if (!price) throw new Error('No price is set for this model.')
  const cached = Math.min(cachedInputTokens, inputTokens)
  return Math.round(((inputTokens - cached) * price.cacheWrite + cached * price.cachedInput + outputTokens * price.output) * 1_000) + extraNanos
}

// Cautious estimates for each web search and each generated image.
export const EXTRA_COSTS = { webSearch: 25_000_000, image: 50_000_000 } as const

export function withinBudget(rows: { costNanos?: number }[], budgetUsd: number): boolean {
  return rows.reduce((total, row) => total + (row.costNanos ?? 0), 0) < budgetUsd * 1e9
}
