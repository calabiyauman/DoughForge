import { RejectedAction, type AssistantSession, type PendingAction } from '@/components/workspace/assistant/session'
import { executeProposal, proposalCustomer, proposalEmail, runTool, type Proposal, type ToolContext } from '@/lib/assistant/tools'
import { deliverOrderEmail, prepareOrderEmail, previewOrderEmail } from '@/lib/orderEmail/service'
import { WorkspaceError } from '@/lib/workspace/errors'
import { summarizeSales } from '@/lib/workspace/salesReport'
import { demoEmailStatus, type DemoWorld } from './backend'
import { DEMO_ACTOR } from './sample'

const PROPOSAL_LIFETIME = 5 * 60_000

// Written in advance: no live model runs in the demo. The proposals are real, though. They come from
// the same code the signed-in assistant uses, and nothing changes until the card is confirmed.
export const EXAMPLES = [
  { id: 'bake', question: 'What do we need to bake for tomorrow?' },
  { id: 'ready', question: 'Riley’s order is packed. Mark DEMO1003 ready.' },
  { id: 'price', question: 'Raise the sourdough to $9.50.' },
  { id: 'waste', question: 'We dropped 2 kg of bread flour. Record it as waste.' },
] as const
export type ExampleId = (typeof EXAMPLES)[number]['id']

export const STARTERS = [
  ...EXAMPLES,
  { id: 'requests', question: 'Which order requests are waiting for a reply?' },
  { id: 'sold', question: 'What sold best in the last two weeks?' },
] as const
export type StarterId = (typeof STARTERS)[number]['id']
type ReplyId = StarterId | 'stock' | 'bakery' | 'fallback'

const CHECK_CARD = 'Check the details in the card below. Nothing is saved until you confirm there.'
const FALLBACK = 'This demo answers from Sample Street Bakery’s sample orders, products, stock and sales. Try one of the questions below, or ask about tomorrow’s bake, waiting requests, sourdough price, bread flour, or what sold. In your own workspace the assistant can work from your bakery’s records. Get early access on this page to use that with your bakery.'

function context({ store, membership }: DemoWorld): ToolContext {
  return { store, actor: DEMO_ACTOR, membership: { ...membership } }
}

function money(cents: number) {
  return (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
}

function plain(text: string) {
  return text.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9.$]+/g, ' ').trim()
}

function matches(question: string, pattern: RegExp) {
  return pattern.test(plain(question))
}

// First match wins. Action questions stay ahead of broader reads so a typed change still proposes it.
export function replyFor(question: string): ReplyId {
  const asked = plain(question)
  if (!asked) return 'fallback'
  const starter = STARTERS.find(({ question: known }) => plain(known) === asked)
  if (starter) return starter.id
  if (matches(question, /\bdemo1003\b/) || (matches(question, /riley/) && matches(question, /\bready\b/))
    || (matches(question, /\bmark\b/) && matches(question, /\bready\b/) && matches(question, /\b(order|packed|demo)\b/))) return 'ready'
  if (matches(question, /\bsourdough\b/) && matches(question, /\b(9\.50|price|raise|reprice)\b/)) return 'price'
  if ((matches(question, /\bflour\b/) && matches(question, /\b(waste|dropped|drop|spill)\b/))
    || (matches(question, /\b2\s*kg\b/) && matches(question, /\bflour\b/))) return 'waste'
  if (matches(question, /\b(bake|baking|production)\b/) || matches(question, /need to (bake|make)/) || matches(question, /\bwhat to make\b/)) return 'bake'
  if (matches(question, /\b(request|requests|waiting)\b/) && matches(question, /\b(order|reply|confirm|new)\b/)) return 'requests'
  if (matches(question, /\b(sold|sales|selling|best)\b/)) return 'sold'
  if (matches(question, /\b(flour|stock|inventory|on hand)\b/)) return 'stock'
  if (matches(question, /\b(hours|locations?|goals?|exampleville|open)\b/)) return 'bakery'
  return 'fallback'
}

async function bakeReply(world: DemoWorld) {
  const { store, membership: { bakeryId } } = world
  const production = await store.listRequests(bakeryId)
  const due = production.filter(({ status }) => status === 'confirmed' || status === 'ready')
    .sort((a, b) => a.preferredDate.localeCompare(b.preferredDate))
  const next = due.filter(({ preferredDate }) => preferredDate === due[0]?.preferredDate)
  if (!next.length) return { text: 'No confirmed orders are waiting to be made.' }
  const totals = new Map<string, number>()
  for (const { name, quantity } of next.flatMap(({ items }) => items)) totals.set(name, (totals.get(name) ?? 0) + quantity)
  return {
    text: `For ${next[0].preferredDate} you have ${next.length} confirmed ${next.length === 1 ? 'order' : 'orders'}: ${
      [...totals].map(([name, quantity]) => `${quantity} × ${name}`).join(', ')}. This covers orders only, not what you bake for the counter.`,
  }
}

async function requestsReply(world: DemoWorld) {
  const waiting = (await world.store.listRequests(world.membership.bakeryId)).filter(({ status }) => status === 'requested')
    .sort((a, b) => a.preferredDate.localeCompare(b.preferredDate))
  if (!waiting.length) return { text: 'No order requests are waiting. New ones from the sample shop show up on Orders.' }
  return {
    text: `${waiting.length} ${waiting.length === 1 ? 'request is' : 'requests are'} waiting: ${waiting.map(({ id, customerName, preferredDate, items }) => (
      `${customerName} (${id.slice(0, 8).toUpperCase()}) for ${preferredDate}: ${items.map(({ quantity, name }) => `${quantity} × ${name}`).join(', ')}`
    )).join('. ')}. Open Orders to confirm one, or ask me to mark a packed order ready.`,
  }
}

async function soldReply(world: DemoWorld) {
  const catalog = await world.store.listCatalog(world.membership.bakeryId)
  const sales = await world.store.listSales(world.membership.bakeryId)
  const summary = summarizeSales(sales, catalog, null)
  const ranked = [...summary.lines].sort((a, b) => b.quantity - a.quantity || b.revenueCents - a.revenueCents)
  const top = ranked[0]
  if (!top) return { text: 'No imported sales are in this sample yet. Import sales has a sample file you can check.' }
  return {
    text: `From ${summary.startDate} to ${summary.endDate}, ${top.name} sold the most at ${top.quantity} units and ${money(top.revenueCents)}. ${
      ranked.slice(1, 3).map(({ name, quantity }) => `${name} followed with ${quantity}`).join('. ')}${ranked.length > 1 ? '. ' : ''}These are the sample bakery’s imported totals, not a live register.`,
  }
}

async function stockReply(world: DemoWorld) {
  const ingredients = await world.store.listIngredients(world.membership.bakeryId)
  if (!ingredients.length) return { text: 'No ingredients are saved in this sample yet.' }
  return {
    text: `On hand: ${ingredients.map(({ name, onHandQuantity, unit }) => `${onHandQuantity} ${unit} ${name}`).join(', ')}. Record waste on Ingredients, or ask me to record the dropped flour.`,
  }
}

async function bakeryReply(world: DemoWorld) {
  const bakery = await world.store.getBakery(world.membership.bakeryId)
  const locations = await world.store.listLocations(world.membership.bakeryId)
  if (!bakery) return { text: 'This sample bakery couldn’t be loaded. Reset the demo to try again.' }
  const closed = bakery.hours.filter(({ closed: shut }) => shut).map(({ day }) => day)
  const open = bakery.hours.find(({ closed: shut }) => !shut)
  const hours = open
    ? `${open.open}–${open.close}${closed.length ? `, closed ${closed.map((day) => day[0].toUpperCase() + day.slice(1)).join(' and ')}` : ''}`
    : 'hours as saved for the sample bakery'
  return {
    text: `${bakery.name} is in ${locations.map(({ name, city }) => `${name}, ${city}`).join(' and ')}. It keeps ${hours}. Weekly goals are ${bakery.goals.weeklyOrders} orders and ${money(bakery.goals.weeklyRevenueCents)}.`,
  }
}

async function propose(world: DemoWorld, id: ReplyId): Promise<{ text: string; proposal?: Proposal }> {
  const { store, membership: { bakeryId } } = world
  const run = async (name: string, args: unknown, text: string) => {
    const { proposal } = await runTool(context(world), name, args)
    return { text: `${text} ${CHECK_CARD}`, proposal }
  }
  switch (id) {
    case 'bake': return bakeReply(world)
    case 'requests': return requestsReply(world)
    case 'sold': return soldReply(world)
    case 'stock': return stockReply(world)
    case 'bakery': return bakeryReply(world)
    case 'ready': return run('propose_order_change', { reference: 'DEMO1003', change: 'ready' }, 'I can mark that order ready. You can also choose to email the customer.')
    case 'price': {
      const item = (await store.listCatalog(bakeryId)).find(({ name }) => name === 'Sourdough loaf')
      return run('propose_product_change', {
        catalogItemId: item?.id ?? '', priceCents: 950, costCents: null, description: null, listedOnShop: null, capacities: null,
      }, 'Here’s the price change.')
    }
    case 'waste': {
      const flour = (await store.listIngredients(bakeryId)).find(({ name }) => name === 'Bread flour')
      return run('propose_stock_change', {
        kind: 'waste', ingredientId: flour?.id ?? '', unit: 'kg', quantity: 2, totalCostCents: null, occurredOn: null, note: 'Dropped',
      }, 'I’ve prepared the waste record.')
    }
    case 'fallback': return { text: FALLBACK }
    default: {
      const exhaustive: never = id
      return exhaustive
    }
  }
}

export interface DemoAssistant {
  session: Pick<AssistantSession, 'actions'>
  ask(question: string): Promise<string>
  // Prepares the review card for a change the visitor asked for. The reply itself comes from the model.
  prepare(question: string): Promise<void>
}

export function createDemoAssistant(world: DemoWorld, onSaved: () => Promise<void>): DemoAssistant {
  let pending: { id: string; expiresAt: number; proposal: Proposal } | null = null
  let asked = 0

  async function describe(): Promise<PendingAction[]> {
    if (!pending || pending.expiresAt <= Date.now()) return []
    const { id, expiresAt, proposal } = pending
    const customer = await proposalCustomer(context(world), proposal)
    const target = await proposalEmail(context(world), proposal)
    return [{
      id, preview: proposal.preview, expiresAt: new Date(expiresAt).toISOString(),
      ...(customer && { customer }),
      ...(target && { email: await previewOrderEmail(world.store, DEMO_ACTOR, world.emails, target) }),
    }]
  }

  return {
    async ask(question) {
      pending = null
      try {
        const { text, proposal } = await propose(world, replyFor(question))
        if (proposal) pending = { id: `demo-${++asked}`, expiresAt: Date.now() + PROPOSAL_LIFETIME, proposal }
        return text
      } catch (error) {
        if (error instanceof WorkspaceError) return 'That’s already changed in this demo, so there’s nothing to propose. Reset the demo to see this example again.'
        throw error
      }
    },
    async prepare(question) {
      const id = replyFor(question)
      if (id !== 'ready' && id !== 'price' && id !== 'waste') return
      pending = null
      try {
        const { proposal } = await propose(world, id)
        if (proposal) pending = { id: `demo-${++asked}`, expiresAt: Date.now() + PROPOSAL_LIFETIME, proposal }
      } catch (error) {
        if (!(error instanceof WorkspaceError)) throw error
      }
    },
    session: {
      async actions(body) {
        switch (body.type) {
          case 'check':
          // The demo has no saved chats.
          case 'organize':
          case 'delete-all': return { actions: [] }
          case 'list': return { actions: await describe() }
          case 'dismiss':
            if (pending?.id === body.id) pending = null
            return { actions: [] }
          case 'confirm': {
            const claimed = pending
            if (!claimed || claimed.id !== body.id || claimed.expiresAt <= Date.now()) throw new RejectedAction('This proposal has expired. Ask again.')
            const { store, emails } = world
            try {
              const target = body.email === undefined ? null : await proposalEmail(context(world), claimed.proposal)
              const prepared = target && await prepareOrderEmail(store, DEMO_ACTOR, emails, target, body.email)
              // Used up before the change runs, as in the signed-in assistant.
              pending = null
              await executeProposal(context(world), claimed.proposal)
              const email = prepared && demoEmailStatus(await deliverOrderEmail(emails, prepared))
              await onSaved()
              return { actions: [], ...(email && { email }) }
            } catch (error) {
              if (error instanceof WorkspaceError) throw new RejectedAction('This change wasn’t saved because something changed since the preview. Ask again.')
              throw error
            }
          }
          default: {
            const exhaustive: never = body
            return exhaustive
          }
        }
      },
    },
  }
}
