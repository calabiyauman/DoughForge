import OpenAI from 'openai'
import { WorkspaceError } from '@/lib/workspace/errors'
import type { MembershipRole } from '@/lib/workspace/types'

export const TEMPORARY_PROBLEM = 'The assistant has a temporary problem and couldn’t answer. Nothing in your bakery was changed. Try again in a few minutes.'
const BILLING_CODES = ['insufficient_quota', 'billing_hard_limit_reached']

// A rejected key, missing model access or used-up credit. Waiting doesn't fix these.
function connectionRefused(error: unknown): boolean {
  return error instanceof OpenAI.APIError
    && ([401, 403, 404].includes(Number(error.status)) || BILLING_CODES.includes(error.code ?? ''))
}

// What the chat says when a reply fails. Never include anything the provider sent.
export function chatFailure(error: unknown, role: MembershipRole): string {
  if (error instanceof WorkspaceError) return 'Chat interrupted. Refresh the workspace and try again.'
  if (!connectionRefused(error)) return TEMPORARY_PROBLEM
  console.error(`Assistant replies are failing: OpenAI refused the request (HTTP ${(error as { status?: number }).status}).`)
  return role === 'owner'
    ? 'The assistant can’t answer because its AI connection needs attention. Nothing in your bakery was changed. Trying again won’t help until the connection is fixed.'
    : 'The assistant can’t answer right now. Nothing in your bakery was changed. Let your bakery’s owner know.'
}
