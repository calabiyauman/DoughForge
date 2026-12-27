import { createHash } from 'node:crypto'
import { customerName } from '@/lib/assistant/domain'
import { orderReference } from '@/lib/workspace/orderReference'
import type { Location, ShopRequest } from '@/lib/workspace/types'
import type { EmailKind } from './types'

// Line breaks and hidden characters can't reach a header or disguise the text.
function oneLine(value: string, max = 120): string {
  const text = value.replace(/[\p{C}\p{Z}]+/gu, ' ').trim()
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

function headline(kind: EmailKind, bakery: string, order: ShopRequest): { subject: string; opening: string } {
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
    default: {
      const exhaustive: never = kind
      return exhaustive
    }
  }
}

// Only what the saved order says. No prices or payment status, because DoughForge
// takes no payments and an amount could read as a bill or a receipt.
export function composeOrderEmail(kind: EmailKind, { order, bakeryName, location, from, replyTo }: {
  order: ShopRequest; bakeryName: string; location: Location | null; from: string; replyTo: string | null
}) {
  const bakery = oneLine(bakeryName)
  const { subject, opening } = headline(kind, bakery, order)
  // The public types this name, so anything that looks like a link or contact is left out.
  const name = customerName(order.customerName)
  const date = new Date(`${order.preferredDate}T12:00:00Z`)
    .toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
  const place = [order.locationName || location?.name, location?.city, location?.region].flatMap(part => part ? [oneLine(part)] : []).join(', ')
  const text = [
    name ? `Hi ${name},` : 'Hello,',
    opening,
    [`${order.fulfillment === 'pickup' ? 'Pickup' : 'Local delivery'}: ${date}`, ...(place ? [`Location: ${place}`] : [])].join('\n'),
    ['Items:', ...order.items.map(item => `${item.quantity} × ${oneLine(item.name)}`)].join('\n'),
    replyTo ? `Questions? Reply to this email to reach ${bakery}.` : `Questions? Contact ${bakery} directly. Replies to this email may not reach the bakery.`,
  ].join('\n\n')
  const html = `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#202435">${
    text.split('\n\n').map(part => `<p>${escapeHtml(part).replace(/\n/g, '<br>')}</p>`).join('')}</div>`
  const message = { from, to: order.email, replyTo, subject, text, html }
  return { ...message, fingerprint: createHash('sha256').update(JSON.stringify(message)).digest('hex') }
}

export type ComposedEmail = ReturnType<typeof composeOrderEmail>
