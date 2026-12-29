import { SANDBOX_STRIPE_ACCOUNT_ID } from '@/lib/billing/sandboxCatalog'
import { sandboxStripeKey, STRIPE_ACCOUNT_ENV } from '@/lib/billing/config'

const STRIPE_VERSION = '2026-12-16.endive'

export async function stripeSandbox(
  path: string,
  fields?: Record<string, string>,
  token?: string,
  env: Record<string, string | undefined> = process.env
) {
  const key = sandboxStripeKey(env)
  if (!key) throw new Error('Sandbox billing is not configured')
  const result = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: fields ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${key}`,
      'Stripe-Version': STRIPE_VERSION,
      ...(token ? { 'Idempotency-Key': token } : {}),
    },
    body: fields ? new URLSearchParams(fields) : undefined,
    cache: 'no-store',
  })
  if (!result.ok) throw new Error(`Sandbox billing request failed: ${result.status}`)
  const data = await result.json() as { livemode?: boolean; id?: string }
  if (data.livemode) throw new Error('Expected sandbox data')
  return data
}

export async function assertSandboxAccount(env: Record<string, string | undefined> = process.env) {
  const expected = env[STRIPE_ACCOUNT_ENV]?.trim() || SANDBOX_STRIPE_ACCOUNT_ID
  const account = await stripeSandbox('account', undefined, undefined, env) as { id?: string }
  if (account.id !== expected) throw new Error('Stripe account does not match the sandbox catalog')
}
