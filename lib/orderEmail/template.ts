import { createHash } from 'node:crypto'
import { customerName } from '@/lib/assistant/domain'
import { dueLabel, paymentMoney, type OrderPayment } from '@/lib/payments/handles'
import { orderReference } from '@/lib/workspace/orderReference'
import type { Location, ShopRequest } from '@/lib/workspace/types'
import type { StoredEmailKind } from './types'

// Line breaks and hidden characters can't reach a header or disguise the text.
function oneLine(value: string, max = 120): string {
  const text = value.replace(/[\p{C}\p{Z}]+/gu, ' ').trim()
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

function headline(kind: StoredEmailKind, bakery: string, order: ShopRequest): { subject: string; opening: string } {
  const reference = orderReference(order.id)
  switch (kind) {
    case 'confirmed': return {
      subject: `Order ${reference} confirmed by ${bakery}`,
      opening: `${bakery} has confirmed your order ${reference}.`,
    }
    case 'ready': {
      const ready = order.fulfillment === 'pickup' ? 'ready for pickup' : 'ready for local delivery'
      return { subject: `Order ${reference} from ${bakery} is ${ready}`, opening: `Your order ${reference} from ${bakery} is ${ready}.` }
    }
    case 'pickup_reminder_before': return { subject: `Pickup tomorrow: order ${reference} from ${bakery}`, opening: `A reminder that your order ${reference} is scheduled for pickup tomorrow.` }
    case 'pickup_reminder_day': return { subject: `Pickup today: order ${reference} from ${bakery}`, opening: `A reminder that your order ${reference} is scheduled for pickup today.` }
    default: {
      const exhaustive: never = kind
      return exhaustive
    }
  }
}

type EmailPayment = OrderPayment & { statusUrl?: string | null }

// Only for a bakery that saved Venmo or Cash App. Every link here was built on the server.
function paymentBlock({ kind, amountCents, links, statusUrl }: EmailPayment) {
  const heading = `${dueLabel(kind)}: ${paymentMoney(amountCents)}`
  const rows = [
    ...links.map(({ name, handle, url }) => ({ label: `Pay with ${name} (${handle})`, url })),
    ...(statusUrl ? [{ label: 'Order status', url: statusUrl }] : []),
  ]
  return {
    text: [heading, ...rows.map(({ label, url }) => `${label}: ${url}`)].join('\n'),
    html: [escapeHtml(heading), ...rows.map(({ label, url }) => `<a href="${escapeHtml(url)}">${escapeHtml(label)}</a>`)].join('<br>'),
  }
}

// Only what the saved order says. Unless the bakery saved Venmo or Cash App there are no
// prices or payment status, because DoughForge takes no payments and an amount could read
// as a bill or a receipt.
export function composeOrderEmail(kind: StoredEmailKind, { order, bakeryName, location, from, replyTo, payment, statusUrl }: {
  order: ShopRequest; bakeryName: string; location: Location | null; from: string; replyTo: string | null
  payment?: EmailPayment | null
  statusUrl?: string | null
}) {
  const bakery = oneLine(bakeryName)
  const { subject, opening } = headline(kind, bakery, order)
  // The public types this name, so anything that looks like a link or contact is left out.
  const name = customerName(order.customerName)
  const date = new Date(`${order.preferredDate}T12:00:00Z`)
    .toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
  const place = [order.locationName || location?.name, location?.city, location?.region].flatMap(part => part ? [oneLine(part)] : []).join(', ')
  const plain = (part: string) => ({ text: part, html: escapeHtml(part).replace(/\n/g, '<br>') })
  const parts = [
    plain(name ? `Hi ${name},` : 'Hello,'),
    plain(opening),
    plain([`${order.fulfillment === 'pickup' ? 'Pickup' : 'Local delivery'}: ${date}`, ...(order.pickupWindow ? [`Pickup window: ${oneLine(order.pickupWindow)}`] : []), ...(place ? [`Location: ${place}`] : [])].join('\n')),
    plain(['Items:', ...order.items.map(item => `${item.quantity} × ${oneLine(item.name)}`)].join('\n')),
    ...(payment ? [paymentBlock(payment)] : []),
    ...(!payment?.statusUrl && statusUrl ? [{ text: `Order status: ${statusUrl}`, html: `<a href="${escapeHtml(statusUrl)}">View order status</a>` }] : []),
    plain(replyTo ? `Questions? Reply to this email to reach ${bakery}.` : `Questions? Contact ${bakery} directly. Replies to this email may not reach the bakery.`),
  ]
  const text = parts.map(part => part.text).join('\n\n')
  const html = `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#202435">${
    parts.map(part => `<p>${part.html}</p>`).join('')}</div>`
  const message = { from, to: order.email, replyTo, subject, text, html }
  return { ...message, fingerprint: createHash('sha256').update(JSON.stringify(message)).digest('hex') }
}

export type ComposedEmail = ReturnType<typeof composeOrderEmail>
