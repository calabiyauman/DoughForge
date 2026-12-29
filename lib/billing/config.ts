type EnvMap = Record<string, string | undefined>

export const CREDIT_METERING_ENV = 'DOUGHFORGE_CREDIT_METERING'
export const STRIPE_SANDBOX_SECRET_ENV = 'STRIPE_SANDBOX_SECRET_KEY'
export const STRIPE_SANDBOX_WEBHOOK_ENV = 'STRIPE_SANDBOX_WEBHOOK_SECRET'
export const STRIPE_SANDBOX_ORIGIN_ENV = 'STRIPE_SANDBOX_ORIGIN'
export const STRIPE_SANDBOX_TAX_ENV = 'STRIPE_SANDBOX_TAX'
export const STRIPE_ACCOUNT_ENV = 'SANDBOX_STRIPE_ACCOUNT_ID'

export function creditMeteringEnabled(env: EnvMap = process.env): boolean {
  return env[CREDIT_METERING_ENV] === 'true'
}

export function sandboxStripeKey(env: EnvMap = process.env): string | null {
  if (env.VERCEL_ENV === 'production') return null
  const key = env[STRIPE_SANDBOX_SECRET_ENV]?.trim() ?? ''
  if (!/^[sr]k_test_/.test(key)) return null
  return key
}

export function sandboxWebhookSecret(env: EnvMap = process.env): string | null {
  if (env.VERCEL_ENV === 'production') return null
  const secret = env[STRIPE_SANDBOX_WEBHOOK_ENV]?.trim() ?? ''
  return secret || null
}

export function sandboxOrigin(env: EnvMap = process.env): string | null {
  const origin = env[STRIPE_SANDBOX_ORIGIN_ENV]?.trim() ?? env.BETTER_AUTH_URL?.trim() ?? ''
  if (!origin) return null
  try {
    const url = new URL(origin)
    if (url.origin !== origin.replace(/\/$/, '') && url.origin !== origin) return null
    return url.origin
  } catch {
    return null
  }
}

export function sandboxTaxEnabled(env: EnvMap = process.env): boolean {
  return env[STRIPE_SANDBOX_TAX_ENV] === 'true'
}

export function packCheckoutEnabled(env: EnvMap = process.env): boolean {
  return Boolean(sandboxStripeKey(env) && sandboxOrigin(env) && sandboxWebhookSecret(env))
}
