import { providerName, type ConnectionRecord, type ProviderId } from './types'

const DAY = 24 * 60 * 60 * 1000
export const RECONNECT_AFTER = 60 * DAY
// How early the owner is reminded.
export const REMIND_BEFORE = 7 * DAY

export type ReconnectState = 'fine' | 'soon' | 'due'

export interface Reconnect {
  by: string
  state: ReconnectState
}

export interface ReconnectNotice extends Reconnect {
  provider: ProviderId
  name: string
}

export function isMeta(provider: ProviderId): provider is 'facebook' | 'instagram' {
  return provider === 'facebook' || provider === 'instagram'
}

// Facebook and Instagram are reconnected every 60 days, or sooner if Meta ends access first.
export function reconnectBy({ createdAt, expiresAt }: Pick<ConnectionRecord, 'createdAt' | 'expiresAt'>): Date {
  return new Date(Math.min(expiresAt.getTime(), createdAt.getTime() + RECONNECT_AFTER))
}

export function reconnectOf(record: ConnectionRecord, now = Date.now()): Reconnect {
  const by = reconnectBy(record)
  const left = by.getTime() - now
  const state: ReconnectState = record.status !== 'active' || left <= 0 ? 'due' : left <= REMIND_BEFORE ? 'soon' : 'fine'
  return { by: by.toISOString(), state }
}

export function reconnectNotices(records: ConnectionRecord[], now = Date.now()): ReconnectNotice[] {
  return records
    .filter(record => isMeta(record.provider) && (record.status === 'active' || record.status === 'needs-reconnecting'))
    .map(record => ({ provider: record.provider, name: providerName(record.provider), ...reconnectOf(record, now) }))
    .filter(notice => notice.state !== 'fine')
}
