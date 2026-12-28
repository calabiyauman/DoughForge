import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { randomUUID } from 'node:crypto'
import { getAuth } from '@/lib/auth'
import { getMongoDb } from '@/lib/workspace/mongo'

export const dynamic = 'force-dynamic'

const plans = [
  {
    "name": "Cottage",
    "amount": 79,
    "interval": "month",
    "id": "price_1UrhoXAKeisHAGoB5T2J4nVL"
  },
  {
    "name": "Professional",
    "amount": 179,
    "interval": "month",
    "id": "price_1UrhokAKeisHAGoBvRRdmkzK"
  },
  {
    "name": "Multi-Location",
    "amount": 299,
    "interval": "month",
    "id": "price_1UrhoqAKeisHAGoBGHttxJUK"
  },
  {
    "name": "Cottage",
    "amount": 790,
    "interval": "year",
    "id": "price_1UrhpnAKeisHAGoBRMMLrtjq"
  },
  {
    "name": "Professional",
    "amount": 1790,
    "interval": "year",
    "id": "price_1Urhq7AKeisHAGoBUn9QRnSx"
  },
  {
    "name": "Multi-Location",
    "amount": 2990,
    "interval": "year",
    "id": "price_1UrhqKAKeisHAGoBtQDKcPPW"
  }
]

async function context() {
  const key = process.env.STRIPE_SANDBOX_SECRET_KEY
  const origin = process.env.STRIPE_SANDBOX_ORIGIN
  if (process.env.VERCEL_ENV === 'production' || !key || !/^[sr]k_test_/.test(key)
      || !origin || new URL(origin).origin !== origin || !origin.startsWith('https://')) notFound()
  const session = await (await getAuth()).api.getSession({ headers: headers() })
  if (!session) notFound()
  const user = session.user
  const rows = (await getMongoDb()).collection<{
    _id: string, customer?: string, attempt?: string, price?: string, checkout?: string
  }>('stripeSandboxBilling')
  return { key, rows, user, url: origin + '/sandbox-billing' }
}

async function stripe(key: string, path: string, fields?: Record<string,string>, token?: string) {
  const result = await fetch('https://api.stripe.com/v1/' + path, {
    method: fields ? 'POST' : 'GET',
    headers: {
      Authorization: 'Bearer ' + key,
      'Stripe-Version': '2025-09-30.clover',
      ...(token ? { 'Idempotency-Key': token } : {}),
    },
    body: fields ? new URLSearchParams(fields) : undefined,
    cache: 'no-store',
  })
  if (!result.ok) throw new Error('Sandbox billing request failed: ' + result.status)
  const data = await result.json()
  if (data.livemode) throw new Error('Expected sandbox data')
  return data
}

async function submit(form: FormData) {
  'use server'
  const { key, rows, user, url } = await context()
  const choice = form.get('choice')
  const plan = plans.find(p => p.id === choice)
  if (!plan && choice !== 'portal') notFound()
  const filter = { _id: user.id }
  let row = await rows.findOne(filter)
  if (!row?.customer) {
    if (!plan) notFound()
    await rows.updateOne(filter, { $setOnInsert: { _id: user.id } }, { upsert: true })
    const customer = await stripe(key, 'customers', {
      'metadata[doughforge_user]': user.id,
    }, 'df-customer-' + user.id)
    await rows.updateOne({ ...filter, customer: { $exists: false } }, { $set: { customer: customer.id } })
    row = await rows.findOne(filter)
  }
  const customer = row?.customer
  if (!row || !customer) throw new Error('Missing sandbox customer')
  if (!plan) {
    const portal = await stripe(key, 'billing_portal/sessions', {
      customer, return_url: url, configuration: 'bpc_1Urhx7AKeisHAGoBxWyvLxbG',
    })
    redirect(portal.url)
  }

  // Reuse an open session even across tabs. Release the lock only after Stripe
  // confirms expiry or completion, then check for a blocking subscription.
  if (row.checkout) {
    const prior = await stripe(key, 'checkout/sessions/' + row.checkout)
    if (prior.status === 'open') {
      if (row.price !== plan.id) redirect(url)
      redirect(prior.url)
    }
    if (!['expired','complete'].includes(prior.status)) redirect(url)
    await rows.updateOne({ ...filter, attempt: row.attempt }, {
      $unset: { checkout: '', price: '', attempt: '' },
    })
  }
  const attempt = await rows.findOneAndUpdate({ ...filter, attempt: { $exists: false } },
    { $set: { attempt: randomUUID(), price: plan.id } }, { returnDocument: 'after' })
    ?? await rows.findOne(filter)
  if (!attempt?.attempt || !attempt.price) redirect(url)
  if (attempt.price !== plan.id) redirect(url)
  const lock = { ...filter, attempt: attempt.attempt }
  const subs = await stripe(key, 'subscriptions?customer=' + customer + '&status=all&limit=100')
  if (subs.has_more || subs.data.some((s: {status:string}) =>
    !['canceled','incomplete_expired'].includes(s.status))) {
    await rows.updateOne(lock, { $unset: { attempt: '', price: '', checkout: '' } })
    redirect(url + '?manage=1')
  }
  const checkout = await stripe(key, 'checkout/sessions', {
    customer, mode: 'subscription', success_url: url, cancel_url: url,
    'subscription_data[billing_mode][type]': 'flexible',
    'line_items[0][price]': attempt.price, 'line_items[0][quantity]': '1',
    billing_address_collection: 'required', 'customer_update[address]': 'auto',
    'automatic_tax[enabled]': process.env.STRIPE_SANDBOX_TAX === 'true' ? 'true' : 'false',
  }, attempt.attempt)
  await rows.updateOne(lock, { $set: { checkout: checkout.id } })
  redirect(checkout.url)
}

export default async function Billing() {
  if (!isWorkspaceConfigured()) {
    const key = process.env.STRIPE_SANDBOX_SECRET_KEY
    if (process.env.VERCEL_ENV !== 'preview' || !key || !/^[sr]k_test_/.test(key)) notFound()
    // Read-only preflight before preview authentication is provisioned.
    const response = await fetch('https://api.stripe.com/v1/prices?active=true&limit=100', {
      headers: { Authorization: 'Bearer ' + key },
      next: { revalidate: 300 },
    })
    const prices = response.ok ? (await response.json()).data : []
    const verified = plans.every(plan => prices.some((p: {
      id: string, livemode: boolean, unit_amount: number, currency: string,
      recurring?: { interval: string, interval_count: number }
    }) => p.id === plan.id && p.livemode === false && p.currency === 'usd'
      && p.unit_amount === plan.amount * 100 && p.recurring?.interval === plan.interval
      && p.recurring.interval_count === 1))
    return <main className="mx-auto max-w-xl space-y-4 p-8">
      <h1 className="text-2xl font-bold">DoughForge billing sandbox</h1>
      <p>{verified ? 'All six sandbox prices verified.' : 'Sandbox price verification failed.'}</p>
      <p>Checkout is disabled until preview sign-in and database configuration are ready.</p>
    </main>
  }
  const { key, rows, user } = await context()
  const row = await rows.findOne({ _id: user.id })
  const sub = row?.customer
    ? (await stripe(key, 'subscriptions?customer=' + row.customer + '&limit=1')).data[0]
    : null
  const pending = row?.checkout && !sub
    ? (await stripe(key, 'checkout/sessions/' + row.checkout)).status === 'open'
    : !!row?.attempt
  const current = plans.find(p => p.id === sub?.items.data[0]?.price.id)
  return <main className="mx-auto max-w-3xl space-y-6 p-8">
    <h1 className="text-3xl font-bold">DoughForge billing sandbox</h1>
    <p>Test cards only. No real charges. Automatic tax is {process.env.STRIPE_SANDBOX_TAX === 'true' ? 'on' : 'off'}.</p>
    {sub && <p>{current?.name} · {current?.interval} · {sub.status}
      {sub.cancel_at_period_end && ' · Cancels at period end'}</p>}
    <form action={submit} className="grid gap-4 sm:grid-cols-2">
      {row?.customer && <button className="rounded border p-4 sm:col-span-2" name="choice" value="portal">
        Manage billing and invoices
      </button>}
      {!sub && plans.filter(p => !pending || row?.price === p.id).map(p => <button className="rounded border p-4" key={p.id} name="choice" value={p.id}>
        {p.name} · ${p.amount}/{p.interval}
      </button>)}
    </form>
    {!sub && pending && <p>Resume your checkout above or wait for it to expire to change plans.</p>}
  </main>
}
