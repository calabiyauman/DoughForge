import { BAKERY_CONTROLS, suspendedIds } from '@/lib/admin/suspension'
import { sendAutomaticPickupReminder } from '@/lib/orderEmail/service'
import { takeAutomaticRecipient } from '@/lib/orderEmail/mongo'
import { duePickupReminder } from '@/lib/orderEmail/reminders'
import { orderEmails } from '@/lib/orderEmail/server'
import type { OrderEmailRecord, PickupReminderKind } from '@/lib/orderEmail/types'
import { orderLinkKeys } from '@/lib/payments/orderStatus'
import { isScheduledRequest } from '@/lib/trends/eventSchedule'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getMongoDb } from '@/lib/workspace/mongo'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import type { Bakery, ShopRequest } from '@/lib/workspace/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function GET(request: Request) {
  if (!isScheduledRequest(request, process.env.CRON_SECRET)) return new Response('Unauthorized', { status: 401 })
  if (!isWorkspaceConfigured()) return new Response('Workspace unavailable', { status: 503 })
  try {
    const db = await getMongoDb()
    const emails = await orderEmails()
    if (!emails.channel) return Response.json({ skipped: 'Order email unavailable' }, { headers: { 'Cache-Control': 'no-store' } })
    const store = await getMongoWorkspaceStore()
    const keys = orderLinkKeys()
    const bakeries = await db.collection<Bakery>('bakeries').find({ 'storefront.pickupReminders': true, onboardingComplete: true }).toArray()
    const suspended = await suspendedIds(db, BAKERY_CONTROLS, bakeries.map(bakery => bakery.id))
    const candidates: Array<{ id: string; kind: PickupReminderKind }> = []
    const now = new Date()
    for (const bakery of bakeries) {
      if (suspended.has(bakery.id)) continue
      const due = duePickupReminder(now, bakery.timezone)
      if (!due) continue
      const orders = await db.collection<ShopRequest>('requests').find({ bakeryId: bakery.id, fulfillment: 'pickup', preferredDate: due.date, status: { $in: ['confirmed', 'ready'] } }).toArray()
      const sent = await db.collection<OrderEmailRecord>('orderEmails').find({ bakeryId: bakery.id, kind: due.kind, orderId: { $in: orders.map(order => order.id) } }).toArray()
      const already = new Set(sent.map(record => record.orderId))
      for (const order of orders) if (!already.has(order.id)) candidates.push({ id: order.id, kind: due.kind })
    }
    let sent = 0
    let failed = 0
    let processed = 0
    const started = Date.now()
    for (let i = 0; i < candidates.length && Date.now() - started < 40_000; i += 8) {
      const batch = candidates.slice(i, i + 8)
      const results = await Promise.allSettled(batch.map(({ id, kind }) => sendAutomaticPickupReminder(store, emails, id, kind,
        order => takeAutomaticRecipient(db, order.bakeryId, order.email, keys.secret))))
      processed += batch.length
      sent += results.filter(result => result.status === 'fulfilled' && result.value?.state === 'sent').length
      failed += results.filter(result => result.status === 'rejected' || (result.status === 'fulfilled' && result.value && result.value.state !== 'sent')).length
    }
    return Response.json({ sent, failed, remaining: Math.max(0, candidates.length - processed) }, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    console.error('Pickup reminder job failed.')
    return new Response('Pickup reminder job failed', { status: 503 })
  }
}
