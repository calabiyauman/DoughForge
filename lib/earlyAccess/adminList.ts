import { requestKey, type RolloutState } from '@/lib/admin/invites'
import type { Demo } from '@/lib/demoBooking/store'
import { showWhen } from '@/lib/demoBooking/when'
import type { EarlyAccessRequest, Welcome } from './types'
import { UTM_KEYS, type UtmTags } from './utm'

const day = (at: Date) => new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' }).format(at)

export function marketingLabel({ consent, unsubscribedAt }: EarlyAccessRequest): string {
  if (unsubscribedAt) return `Unsubscribed ${day(unsubscribedAt)}`
  return consent ? `Agreed ${day(consent.at)}` : 'Didn’t agree'
}

export function welcomeLabel(welcome: Welcome | null): string {
  if (!welcome) return 'Not sent'
  switch (welcome.state) {
    case 'sent': return `Sent ${day(welcome.at)}`
    case 'failed': return 'Not sent. It didn’t go through.'
    case 'unknown': return 'Not confirmed. It may not have arrived.'
    default: {
      const exhaustive: never = welcome.state
      return exhaustive
    }
  }
}

export function campaignLabel(utm: UtmTags | undefined): string {
  const tags = UTM_KEYS.filter(key => utm?.[key]).map(key => `${key.slice(4)}: ${utm?.[key]}`)
  return tags.length ? tags.join(' · ') : 'None'
}

export function inviteLabel(state: RolloutState | undefined, now: Date): string {
  if (!state) return 'Not invited'
  switch (state.status) {
    case 'new': return 'Not invited'
    case 'invited': return state.linkExpiresAt && state.linkExpiresAt > now ? 'Invited' : 'Invite expired'
    case 'joined': return 'Joined'
    case 'declined': return 'Declined'
    default: {
      const exhaustive: never = state.status
      return exhaustive
    }
  }
}

export function demoLabel({ status, start }: Pick<Demo, 'status' | 'start'>, timeZone: string, now: Date): string {
  switch (status) {
    case 'requested': return 'Asked for a demo'
    case 'booked': return start && start > now ? `Booked for ${showWhen(start, timeZone)}` : 'Demo time passed'
    case 'cancelled': return 'Cancelled'
    case 'done': return 'Done'
    case 'no-show': return 'No-show'
    default: {
      const exhaustive: never = status
      return exhaustive
    }
  }
}

// What matters most about someone with several demos: one still to come, then one they're
// waiting for, then the latest.
export function mainDemo(demos: readonly Demo[], now: Date): Demo | undefined {
  return demos.find(({ status, start }) => status === 'booked' && start && start > now)
    ?? demos.find(({ status }) => status === 'requested')
    ?? [...demos].sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0]
}

export function adminList({ requests, states, demos, timeZone, search, now }: {
  requests: readonly EarlyAccessRequest[]
  states: Map<string, RolloutState>
  demos: readonly Demo[]
  timeZone: string
  search: string
  now: Date
}) {
  const wanted = search.toLowerCase()
  return requests
    .filter(({ email, name, bakeryName, utm }) => [email, name, bakeryName, ...Object.values(utm ?? {})].some(value => value.toLowerCase().includes(wanted)))
    .map(request => {
      const key = requestKey(request.email)
      const demo = mainDemo(demos.filter(({ person }) => person === key), now)
      return {
        ...request, key, marketing: marketingLabel(request), confirmation: welcomeLabel(request.welcome), invite: inviteLabel(states.get(key), now),
        demo: demo ? demoLabel(demo, timeZone, now) : 'None', campaign: campaignLabel(request.utm),
      }
    })
}
