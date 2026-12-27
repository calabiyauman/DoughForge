import type { EarlyAccessRequest, EarlyAccessStore } from '@/lib/earlyAccess/types'
import { requestKey, type InviteStore, type RolloutState, type RolloutStatus } from './invites'

type RolloutPerson = Pick<EarlyAccessRequest, 'name' | 'email' | 'bakeryName' | 'createdAt' | 'expiresAt'> & {
  key: string
  // Invited by the owner without having asked for early access.
  direct: boolean
}
export type RolloutRequest = RolloutState & RolloutPerson

const NEW: RolloutState = { status: 'new', updatedAt: null, linkExpiresAt: null }

// Everyone who asked for early access or was invited without asking, newest first.
export async function rolloutPeople(earlyAccess: EarlyAccessStore, invites: InviteStore): Promise<RolloutPerson[]> {
  const [requests, invited] = await Promise.all([earlyAccess.list(), invites.people()])
  const asked = requests.map(({ name, email, bakeryName, createdAt, expiresAt }) => (
    { key: requestKey(email), name, email, bakeryName, createdAt, expiresAt, direct: false }
  ))
  const askedKeys = new Set(asked.map(({ key }) => key))
  // Someone invited first who asked later is shown once, as a request.
  return [...asked, ...invited.filter(({ key }) => !askedKeys.has(key)).map(person => ({ ...person, direct: true }))]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
}

export async function rolloutRequests(earlyAccess: EarlyAccessStore, invites: InviteStore): Promise<RolloutRequest[]> {
  const people = await rolloutPeople(earlyAccess, invites)
  const states = await invites.states(people.map(({ key }) => key))
  return people.map(person => ({ ...person, ...(states.get(person.key) ?? NEW) }))
}

// The request list belongs to another part of the app. If a request was deleted there,
// its status and unused invite link go too. Someone invited first who asked later is kept
// only as a request, so deleting that request really removes them.
export async function tidyRollout(earlyAccess: EarlyAccessStore, invites: InviteStore): Promise<void> {
  // Read in this order, so a request that arrives in between isn't mistaken for a deleted one.
  const known = await invites.knownKeys()
  const current = await rolloutPeople(earlyAccess, invites)
  await invites.dropPeople(current.filter(({ direct }) => !direct).map(({ key }) => key))
  const currentKeys = new Set(current.map(({ key }) => key))
  await invites.forget(known.filter(key => !currentKeys.has(key)))
}

export function countByStatus(requests: { status: RolloutStatus }[]): Record<RolloutStatus, number> {
  const counts = { new: 0, invited: 0, joined: 0, declined: 0 }
  for (const { status } of requests) counts[status]++
  return counts
}
