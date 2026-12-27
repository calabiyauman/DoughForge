import { isKillSwitchSurfaceDisabled } from '@/lib/workspace/killSwitch'

type Env = Record<string, string | undefined>

export const DEFAULT_BAKERY_DAILY_TURNS = 200
export const DEFAULT_MONTHLY_BUDGET_USD = 10

export type AssistantAvailability = { state: 'ready'; domainKey: string } | { state: 'not-set-up' } | { state: 'paused' }

// Only this public subset may cross the server component boundary.
export function assistantAvailability(env: Env = process.env): AssistantAvailability {
  if (isKillSwitchSurfaceDisabled('assistant', env)) return { state: 'paused' }
  const domainKey = env.CHATKIT_DOMAIN_KEY?.trim()
  if (!domainKey || !env.OPENAI_API_KEY?.trim() || domainKey === env.OPENAI_API_KEY.trim() ||
      /^sk-/i.test(domainKey) || (domainKey === 'local-dev' && env.NODE_ENV === 'production')) {
    return { state: 'not-set-up' }
  }
  return { state: 'ready', domainKey }
}

export function assistantConfig(env: Env = process.env) {
  const availability = assistantAvailability(env)
  return availability.state === 'ready' ? { domainKey: availability.domainKey } : null
}

// Estimated OpenAI dollars one bakery may use per UTC calendar month. 0 blocks
// every message. Anything that isn't a sensible amount uses the default.
export function monthlyBudgetUsd(env: Env = process.env): number {
  const value = env.ASSISTANT_BAKERY_MONTHLY_BUDGET_USD?.trim() ?? ''
  return /^\d{1,5}(?:\.\d{1,2})?$/.test(value) && Number(value) <= 10_000 ? Number(value) : DEFAULT_MONTHLY_BUDGET_USD
}

// Messages one bakery may send per UTC day, shared by all its members. 0 blocks
// every message. Anything that isn't a sensible whole number uses the default.
export function bakeryDailyTurns(env: Env = process.env): number {
  const value = env.ASSISTANT_BAKERY_DAILY_TURNS?.trim() ?? ''
  return /^\d{1,5}$/.test(value) && Number(value) <= 10_000 ? Number(value) : DEFAULT_BAKERY_DAILY_TURNS
}
