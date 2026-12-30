import { WorkspaceValidationError } from '@/lib/workspace/errors'
import { buildInvoiceFromRequest } from '@/lib/workspace/invoices'
import { orderReference } from '@/lib/workspace/orderReference'
import type { Bakery, BakeryPaymentHandles, Invoice, RequestStatus, ShopRequest } from '@/lib/workspace/types'

// Links that open the bakery's own Venmo or Cash App. DoughForge never moves or checks
// this money: staff still record what they received. Safe for the browser.

export const PAYMENT_SERVICES = ['venmo', 'cashApp'] as const
export type PaymentService = (typeof PAYMENT_SERVICES)[number]

export type PaymentLink = { service: PaymentService; name: string; handle: string; url: string }
export type PaymentDue = { kind: 'deposit' | 'balance'; amountCents: number }
export type OrderPayment = PaymentDue & { links: PaymentLink[] }
export type StaffPayment = { payment: OrderPayment | null; statusUrl: string | null }

export const NO_PAYMENT_HANDLES: BakeryPaymentHandles = { venmo: '', cashApp: '' }
export const MAX_LINK_CENTS = 1_000_000

// Venmo's own rule for personal and business usernames.
const VENMO = /^[A-Za-z][A-Za-z0-9_-]{4,29}$/
// Cash App: letters and numbers, at least one letter, 20 at most.
const CASH_APP = /^(?=.*[A-Za-z])[A-Za-z0-9]{1,20}$/

const VENMO_HOSTS = ['venmo.com', 'www.venmo.com', 'account.venmo.com']
const CASH_APP_HOSTS = ['cash.app', 'www.cash.app', 'cash.me']
// Pages on venmo.com that look like a username in the older venmo.com/<name> form.
const VENMO_PAGES = new Set(['about', 'account', 'braintree', 'business', 'legal', 'payment', 'payment-link', 'privacy', 'resources', 'search', 'signup', 'settings', 'terms'])

export function isPaymentService(value: unknown): value is PaymentService {
  return typeof value === 'string' && (PAYMENT_SERVICES as readonly string[]).includes(value)
}

export function paymentServiceName(service: PaymentService): string {
  switch (service) {
    case 'venmo': return 'Venmo'
    case 'cashApp': return 'Cash App'
    default: {
      const exhaustive: never = service
      return exhaustive
    }
  }
}

function prefix(service: PaymentService): string {
  switch (service) {
    case 'venmo': return '@'
    case 'cashApp': return '$'
    default: {
      const exhaustive: never = service
      return exhaustive
    }
  }
}

export const shownHandle = (service: PaymentService, handle: string) => handle ? `${prefix(service)}${handle}` : ''

export function isPaymentHandle(service: PaymentService, value: unknown): value is string {
  if (typeof value !== 'string') return false
  switch (service) {
    case 'venmo': return VENMO.test(value)
    case 'cashApp': return CASH_APP.test(value)
    default: {
      const exhaustive: never = service
      return exhaustive
    }
  }
}

function problem(service: PaymentService): string {
  switch (service) {
    case 'venmo': return 'Enter a Venmo username of 5 to 30 letters, numbers, hyphens or underscores, starting with a letter.'
    case 'cashApp': return 'Enter a $cashtag of up to 20 letters and numbers, with at least one letter.'
    default: {
      const exhaustive: never = service
      return exhaustive
    }
  }
}

function decoded(part: string): string | null {
  try {
    return decodeURIComponent(part)
  } catch {
    return null
  }
}

// The handle inside a profile link on that service's own site, or null.
function handleInLink(service: PaymentService, text: string): string | null {
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`)
  } catch {
    return null
  }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port) return null
  const parts = url.pathname.split('/').filter(Boolean).map(decoded)
  if (parts.some(part => part === null)) return null
  const [first = '', second = ''] = parts as string[]
  switch (service) {
    case 'venmo':
      if (!VENMO_HOSTS.includes(url.hostname)) return null
      if (parts.length === 2 && first === 'u') return second
      return parts.length === 1 && !VENMO_PAGES.has(first.toLowerCase()) ? first : null
    case 'cashApp':
      if (!CASH_APP_HOSTS.includes(url.hostname) || !first.startsWith('$')) return null
      if (parts.length === 1 || (parts.length === 2 && /^\d+(\.\d{1,2})?$/.test(second))) return first.slice(1)
      return null
    default: {
      const exhaustive: never = service
      return exhaustive
    }
  }
}

// Accepts "name", "@name" or "$name", and a pasted profile link. Returns the bare handle,
// '' for nothing, or null when it can't be one. Letter case is kept as typed.
export function normalizePaymentHandle(service: PaymentService, value: string): string | null {
  const text = value.trim()
  if (!text) return ''
  if (text.length > 300) return null
  const mark = prefix(service)
  const handle = text.includes('/') || text.includes('.') ? handleInLink(service, text) : text.startsWith(mark) ? text.slice(1) : text
  return isPaymentHandle(service, handle) ? handle : null
}

// Both fields are required, so a half-filled request can't clear one by accident.
export function parsePaymentHandles(value: unknown): BakeryPaymentHandles {
  const record = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
  const issues: string[] = []
  const read = (service: PaymentService) => {
    const given = record[service]
    const handle = typeof given === 'string' ? normalizePaymentHandle(service, given) : null
    if (handle === null) issues.push(problem(service))
    return handle ?? ''
  }
  const handles = { venmo: read('venmo'), cashApp: read('cashApp') }
  if (issues.length) throw new WorkspaceValidationError(issues)
  return handles
}

// For saved values. Anything that isn't a valid handle is dropped.
export function savedPaymentHandles(value: Partial<BakeryPaymentHandles> | null | undefined): BakeryPaymentHandles {
  return {
    venmo: isPaymentHandle('venmo', value?.venmo) ? value.venmo : '',
    cashApp: isPaymentHandle('cashApp', value?.cashApp) ? value.cashApp : '',
  }
}

export function paymentServices(value: Partial<BakeryPaymentHandles> | null | undefined): PaymentService[] {
  const handles = savedPaymentHandles(value)
  return PAYMENT_SERVICES.filter(service => handles[service])
}

export const hasPaymentHandles = (value: Partial<BakeryPaymentHandles> | null | undefined) => paymentServices(value).length > 0

const dollars = (cents: number) => (cents / 100).toFixed(2)
export const paymentMoney = (cents: number) => `$${dollars(cents)}`

// Venmo notes can be public, so the note holds only the order reference.
export function paymentNote(orderId?: string): string {
  const reference = orderId ? orderReference(orderId) : ''
  return reference ? `Order ${reference}` : 'Bakery order'
}

// With an amount, Venmo and Cash App fill it in. Venmo also fills in the note.
// Without one, the link opens the profile.
export function paymentUrl(service: PaymentService, handle: string, amountCents?: number | null, orderId?: string): string {
  if (!isPaymentHandle(service, handle)) throw new WorkspaceValidationError([problem(service)])
  const cents = amountCents && Number.isInteger(amountCents) && amountCents > 0 ? amountCents : 0
  const amount = cents ? dollars(cents) : ''
  switch (service) {
    case 'venmo':
      return amount
        ? `https://venmo.com/${handle}?txn=pay&amount=${amount}&note=${encodeURIComponent(paymentNote(orderId))}`
        : `https://venmo.com/u/${handle}`
    case 'cashApp':
      // Cash App takes payments from $1.
      return cents >= 100 ? `https://cash.app/$${handle}/${amount}` : `https://cash.app/$${handle}`
    default: {
      const exhaustive: never = service
      return exhaustive
    }
  }
}

export function paymentLinks(value: Partial<BakeryPaymentHandles> | null | undefined, amountCents?: number | null, orderId?: string): PaymentLink[] {
  const handles = savedPaymentHandles(value)
  return paymentServices(handles).map(service => ({
    service, name: paymentServiceName(service), handle: shownHandle(service, handles[service]),
    url: paymentUrl(service, handles[service], amountCents, orderId),
  }))
}

// A confirmed order asks for what's left of its deposit first. After that, and once
// the order is ready, it asks for the balance.
export function paymentDue(invoice: Invoice, status: RequestStatus): PaymentDue | null {
  if (invoice.status === 'void' || invoice.status === 'recorded_paid') return null
  const balance = Math.max(0, invoice.totalCents - invoice.depositRecordedCents)
  if (balance <= 0) return null
  const deposit = invoice.depositDueCents - invoice.depositRecordedCents
  if (status === 'confirmed' && deposit > 0 && deposit < balance) return { kind: 'deposit', amountCents: deposit }
  return { kind: 'balance', amountCents: balance }
}

export function dueLabel(kind: PaymentDue['kind']): string {
  switch (kind) {
    case 'deposit': return 'Deposit due'
    case 'balance': return 'Amount due'
    default: {
      const exhaustive: never = kind
      return exhaustive
    }
  }
}

// Customers are asked to pay only after the bakery confirmed and until the order is done.
export function takesPayment(status: RequestStatus): boolean {
  switch (status) {
    case 'confirmed':
    case 'ready': return true
    case 'requested':
    case 'waitlisted':
    case 'completed':
    case 'declined': return false
    default: {
      const exhaustive: never = status
      return exhaustive
    }
  }
}

export function orderPayment(bakery: Bakery, order: Pick<ShopRequest, 'id' | 'bakeryId' | 'status'>, invoice: Invoice | null | undefined): OrderPayment | null {
  if (!takesPayment(order.status) || !invoice || order.bakeryId !== bakery.id || invoice.bakeryId !== bakery.id || invoice.requestId !== order.id) return null
  const due = paymentDue(invoice, order.status)
  if (!due) return null
  const links = paymentLinks(bakery.payments, due.amountCents, order.id)
  return links.length ? { ...due, links } : null
}

// The confirmation email is reviewed before the invoice exists, so this works it out the same way.
export function confirmationPayment(bakery: Bakery, order: ShopRequest, invoice: Invoice | null): OrderPayment | null {
  const confirmed = { ...order, status: 'confirmed' as const }
  return orderPayment(bakery, confirmed, invoice ?? buildInvoiceFromRequest(bakery, confirmed, order.updatedAt, ''))
}

// One line for a reply or a message the owner pastes elsewhere.
export function paymentLine(link: PaymentLink, amountCents?: number | null): string {
  return `Pay ${amountCents ? `${paymentMoney(amountCents)} ` : ''}with ${link.name}: ${link.url}`
}
