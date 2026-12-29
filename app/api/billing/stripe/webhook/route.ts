import { NextResponse } from 'next/server'
import { sandboxWebhookSecret } from '@/lib/billing/config'
import { getMongoBillingStore } from '@/lib/billing/mongoStore'
import { verifyStripeSignature } from '@/lib/billing/stripeSignature'
import { processStripeEvent } from '@/lib/billing/webhook'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  const secret = sandboxWebhookSecret()
  if (!secret) {
    return NextResponse.json({ error: 'Billing webhooks are not available.' }, { status: 503 })
  }
  const payload = await request.text()
  if (!verifyStripeSignature(payload, request.headers.get('stripe-signature'), secret)) {
    return NextResponse.json({ error: 'Invalid signature.' }, { status: 400 })
  }
  let event: { id?: string; type?: string; livemode?: boolean }
  try {
    event = JSON.parse(payload) as { id?: string; type?: string; livemode?: boolean }
  } catch {
    return NextResponse.json({ error: 'Invalid payload.' }, { status: 400 })
  }
  if (!event.id || !event.type || event.livemode) {
    return NextResponse.json({ error: 'Invalid payload.' }, { status: 400 })
  }
  const billing = await getMongoBillingStore()
  const inserted = await billing.insertWebhook({
    id: event.id,
    type: event.type,
    bakeryId: '',
    status: 'received',
    createdAt: new Date().toISOString(),
    processedAt: '',
  })
  if (!inserted) {
    const existing = await billing.getWebhook(event.id)
    if (existing?.status === 'processed' || existing?.status === 'ignored') {
      return NextResponse.json({ received: true, duplicate: true })
    }
  }
  try {
    const result = await processStripeEvent(billing, event as Record<string, unknown>)
    await billing.saveWebhook({
      id: event.id,
      type: event.type,
      bakeryId: result.bakeryId,
      status: result.ignored ? 'ignored' : 'processed',
      createdAt: inserted?.createdAt ?? new Date().toISOString(),
      processedAt: new Date().toISOString(),
    })
    return NextResponse.json({ received: true })
  } catch (error) {
    console.error(error)
    await billing.saveWebhook({
      id: event.id,
      type: event.type,
      bakeryId: '',
      status: 'failed',
      createdAt: inserted?.createdAt ?? new Date().toISOString(),
      processedAt: new Date().toISOString(),
    })
    return NextResponse.json({ error: 'Webhook could not be processed.' }, { status: 500 })
  }
}
