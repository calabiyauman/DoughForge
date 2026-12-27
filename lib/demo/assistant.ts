import { RejectedAction, type AssistantSession, type PendingAction } from '@/components/workspace/assistant/session'
import { executeProposal, proposalCustomer, proposalEmail, runTool, type Proposal, type ToolContext } from '@/lib/assistant/tools'
import { deliverOrderEmail, prepareOrderEmail, previewOrderEmail } from '@/lib/orderEmail/service'
import { WorkspaceError } from '@/lib/workspace/errors'
import { demoEmailStatus, type DemoWorld } from './backend'
import { DEMO_ACTOR } from './sample'

const PROPOSAL_LIFETIME = 5 * 60_000

// Written in advance: no AI runs in the demo. The proposals are real, though. They come from
// the same code the signed-in assistant uses, and nothing changes until the card is confirmed.
export const EXAMPLES = [
  { id: 'bake', question: 'What do we need to bake for tomorrow?' },
  { id: 'ready', question: 'Riley’s order is packed. Mark DEMO1003 ready.' },
  { id: 'price', question: 'Raise the sourdough to $9.50.' },
  { id: 'waste', question: 'We dropped 2 kg of bread flour. Record it as waste.' },
] as const
export type ExampleId = (typeof EXAMPLES)[number]['id']

const CHECK_CARD = 'Check the details in the card below. Nothing is saved until you confirm there.'

function context({ store, membership }: DemoWorld): ToolContext {
  return { store, actor: DEMO_ACTOR, membership: { ...membership } }
}

async function propose(world: DemoWorld, id: ExampleId): Promise<{ text: string; proposal?: Proposal }> {
  const { store, membership: { bakeryId } } = world
  const run = async (name: string, args: unknown, text: string) => {
    const { proposal } = await runTool(context(world), name, args)
    return { text: `${text} ${CHECK_CARD}`, proposal }
  }
  switch (id) {
    case 'bake': {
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
    default: {
      const exhaustive: never = id
      return exhaustive
    }
  }
}

export interface DemoAssistant {
  session: Pick<AssistantSession, 'actions'>
  ask(id: ExampleId): Promise<string>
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
    async ask(id) {
      pending = null
      try {
        const { text, proposal } = await propose(world, id)
        if (proposal) pending = { id: `demo-${++asked}`, expiresAt: Date.now() + PROPOSAL_LIFETIME, proposal }
        return text
      } catch (error) {
        if (error instanceof WorkspaceError) return 'That’s already changed in this demo, so there’s nothing to propose. Reset the demo to see this example again.'
        throw error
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
