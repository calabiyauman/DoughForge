import { createHash } from 'node:crypto'
import type OpenAI from 'openai'
import { invalid, label, type Scope, type Tool, type ToolContext } from '@/lib/assistant/domain'
import { creativeTools, plannedOverrides } from '@/lib/assistant/creativeTools'
import { reads } from '@/lib/assistant/domainReads'
import { writes } from '@/lib/assistant/domainWrites'
import type { OrderEmailTarget } from '@/lib/orderEmail/service'
import { assertMembershipAction, roleAllows } from '@/lib/workspace/authorization'
import { WorkspaceForbiddenError } from '@/lib/workspace/errors'

export type { ToolContext }
export type Proposal = {
  kind: string
  preview: string
  args: unknown
  revision: string
  summary: string
  targetId: string | null
}

const tools = new Map<string, Tool>(Object.entries({ ...reads, ...creativeTools, ...writes }))

export function assistantTools({ actor, membership, creative }: ToolContext): OpenAI.Responses.FunctionTool[] {
  if (!actor.userId || actor.userId !== membership.userId || !membership.bakeryId) return []
  return Array.from(tools).flatMap(([name, tool]) => {
    if ((tool.creative || name === 'propose_planned_product') && !creative) return []
    if (!tool.actions.every(action => roleAllows(membership.role, action) === true)) return []
    if (tool.unless && roleAllows(membership.role, tool.unless)) return []
    const parameters = name === 'propose_planned_product' ? plannedOverrides.schema : tool.parameters
    return [{ type: 'function', name, description: tool.description, parameters, strict: true }]
  })
}

async function authorize({ actor, membership, store, creative, turn }: ToolContext, tool: Tool): Promise<Scope> {
  const { bakeryId } = membership
  if (!bakeryId || !actor.userId || actor.userId !== membership.userId) throw new WorkspaceForbiddenError()
  const current = await store.findMembership(actor.userId, bakeryId)
  if (!current || current.userId !== actor.userId || current.id !== membership.id || current.createdAt !== membership.createdAt
    || current.role !== membership.role || roleAllows(current.role, 'read-bakery') !== true) {
    throw new WorkspaceForbiddenError()
  }
  assertMembershipAction(current, bakeryId, 'read-bakery')
  for (const action of tool.actions) assertMembershipAction(current, bakeryId, action)
  const bakery = await store.getBakery(bakeryId)
  if (!bakery?.onboardingComplete || bakery.id !== bakeryId) throw new WorkspaceForbiddenError()
  return { actor, membership: current, store, bakeryId, bakery, creative, turn }
}

// The closure exists only for this invocation. Persist normalized arguments
// and a fingerprint, never a workspace snapshot or a serialized mutation.
async function prepare(scope: Scope, kind: string, tool: Tool, raw: unknown) {
  if (!('prepare' in tool)) invalid()
  const { args, preview, summary, targetId = null, version, apply } = await tool.prepare(scope, raw)
  const { actor, membership, bakery } = scope
  const revision = createHash('sha256').update(JSON.stringify([
    actor.userId, membership.id, membership.createdAt, membership.role, bakery.id, bakery.createdAt, bakery.name,
    kind, args, preview, summary, targetId, version,
  ])).digest('hex')
  return { proposal: { kind, args, preview: `${label(bakery.name)}: ${preview}`, revision, summary, targetId }, apply }
}

export async function runTool(ctx: ToolContext, name: string, args: unknown): Promise<{ data: unknown; proposal?: Proposal }> {
  const tool = tools.get(name)
  if (!tool) invalid('Unknown assistant tool.')
  const scope = await authorize(ctx, tool)
  if ('read' in tool) return { data: await tool.read(scope, args) }
  const { proposal } = await prepare(scope, name, tool, args)
  return { data: { status: 'awaiting_confirmation', preview: proposal.preview }, proposal }
}

// For the signed-in member's confirmation card.
export async function proposalCustomer(ctx: ToolContext, { kind, targetId }: Proposal): Promise<string | null> {
  const tool = tools.get(kind)
  if (!tool || !('prepare' in tool) || !tool.customer || !targetId) return null
  return tool.customer(await authorize(ctx, tool), targetId)
}

// The customer email our card may offer with this change, if there is one.
export async function proposalEmail(ctx: ToolContext, { kind, args, targetId }: Proposal): Promise<OrderEmailTarget | null> {
  const tool = tools.get(kind)
  const email = tool && 'prepare' in tool && tool.email?.(args)
  if (!email || !targetId) return null
  const { bakeryId } = await authorize(ctx, tool)
  return { orderId: targetId, kind: email, bakeryId }
}

export async function executeProposal(ctx: ToolContext, proposal: Proposal): Promise<void> {
  const tool = tools.get(proposal?.kind)
  if (!tool || !('prepare' in tool)) invalid('Unknown assistant action.')
  const scope = await authorize(ctx, tool)
  const current = await prepare(scope, proposal.kind, tool, proposal.args)
  if (current.proposal.revision !== proposal.revision || current.proposal.preview !== proposal.preview) {
    invalid('This proposal changed. Request a fresh preview.')
  }
  await current.apply()
}
