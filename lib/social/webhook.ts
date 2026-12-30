import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { reconnectBy } from '@/lib/connections/reconnect'
import type { Connections } from '@/lib/connections/service'
import type { ConnectionRecord } from '@/lib/connections/types'
import { conversationKey, type Channel } from './store'

type Json = Record<string, unknown>
const object = (value: unknown): Json => value && typeof value === 'object' && !Array.isArray(value) ? value as Json : {}
const list = (value: unknown): Json[] => Array.isArray(value) ? value.map(object) : []
const text = (value: unknown): string => typeof value === 'string' ? value : ''

export function signedByMeta(body: Buffer, header: string, secret: string): boolean {
  const given = /^sha256=([a-f0-9]{64})$/i.exec(header)?.[1]
  if (!given) return false
  return timingSafeEqual(Buffer.from(given, 'hex'), createHmac('sha256', secret).update(body).digest())
}

export function sameSecret(given: string, expected: string): boolean {
  const hash = (value: string) => createHash('sha256').update(value).digest()
  return !!expected && timingSafeEqual(hash(given), hash(expected))
}

// Meta IDs can arrive as numbers. Keep them as digit strings, including IDs longer than 30 digits.
export function metaAccountId(value: unknown): string {
  const raw = typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? String(value) : text(value)
  return /^\d{1,40}$/.test(raw) ? raw : ''
}

function walkIds(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(walkIds)
  if (!value || typeof value !== 'object') return value
  const next: Json = {}
  for (const [key, entry] of Object.entries(value as Json)) {
    next[key] = (key === 'id' || key === 'user_id' || key === 'app_id') && typeof entry === 'number' && Number.isSafeInteger(entry)
      ? String(entry)
      : walkIds(entry)
  }
  return next
}

export function parseWebhook(raw: string): Json {
  try {
    return object(walkIds(JSON.parse(raw)))
  } catch {
    return {}
  }
}

export function messageText(message: Json, channel: Channel): string {
  const words = text(message.text).slice(0, 8_000)
  const kinds = list(message.attachments).map(entry => text(entry.type).replace(/[^a-z_]/g, '').slice(0, 20) || 'file').slice(0, 5)
  const app = channel === 'instagram' ? 'Instagram' : 'Messenger'
  const attached = kinds.length ? `[Sent ${kinds.join(', ')}. Open ${app} to view it.]` : ''
  if (!words && !attached && message.is_unsupported === true) return `[This message can only be viewed in ${app}.]`
  return [words, attached].filter(Boolean).join('\n')
}

function eventsOf(entry: Json): Json[] {
  const messaging = list(entry.messaging)
  const standby = list(entry.standby)
  const changes = list(entry.changes).flatMap(change => {
    if (text(change.field) !== 'messages') return []
    const value = object(change.value)
    return value.sender || value.message ? [value] : list(value.messaging)
  })
  return [...messaging, ...standby, ...changes].slice(0, 100)
}

async function recordFor(connections: Connections, channel: Channel, account: string): Promise<ConnectionRecord | null> {
  if (channel === 'instagram') return connections.store.forInstagram(account)
  return (await connections.store.forPage(account)) ?? connections.store.forInstagram(account)
}

function routeEvent(record: ConnectionRecord, channel: Channel, account: string, sender: string, recipient: string): { channel: Channel; account: string } | null {
  const page = record.page
  if (!page) return null
  if (channel === 'instagram' || page.instagramId === account) return { channel: 'instagram', account: page.instagramId || account }
  if (page.instagramId && (sender === page.instagramId || recipient === page.instagramId)) {
    return { channel: 'instagram', account: page.instagramId }
  }
  if (page.id === account) return { channel: 'messenger', account: page.id }
  return null
}

export async function receiveMetaEvents(connections: Connections, raw: string): Promise<number> {
  const social = connections.social
  if (!social || connections.paused) return 0
  const payload = parseWebhook(raw)
  const objectName = text(payload.object)
  const incoming: Channel | null = objectName === 'page' ? 'messenger' : objectName === 'instagram' ? 'instagram' : null
  if (!incoming) return 0
  let stored = 0
  const seen = new Map<string, ConnectionRecord | null>()
  for (const entry of list(payload.entry).slice(0, 100)) {
    const account = metaAccountId(entry.id)
    if (!account) continue
    const cacheKey = `${incoming}:${account}`
    if (!seen.has(cacheKey)) seen.set(cacheKey, await recordFor(connections, incoming, account))
    const record = seen.get(cacheKey)
    if (!record?.page) continue
    if (!record.page.messaging || record.status !== 'active' || reconnectBy(record).getTime() <= Date.now()) continue
    for (const event of eventsOf(entry)) {
      const message = object(event.message)
      const mid = text(message.mid).slice(0, 300)
      if (!mid) continue
      const sender = metaAccountId(object(event.sender).id)
      const recipient = metaAccountId(object(event.recipient).id)
      const routed = routeEvent(record, incoming, account, sender, recipient)
      if (!routed) continue
      const echo = message.is_echo === true || sender === routed.account
      const customerId = echo ? recipient : sender
      if (!customerId || (echo ? sender : recipient) !== routed.account) continue
      if (message.is_deleted === true) {
        await social.forgetMessage(record.bakeryId, conversationKey(record.bakeryId, routed.channel, customerId), mid)
        continue
      }
      const body = messageText(message, routed.channel)
      if (!body) continue
      const stamp = Number(event.timestamp)
      const at = new Date(Number.isFinite(stamp) && stamp > 0 ? Math.min(stamp, Date.now()) : Date.now())
      if (await social.receive({ bakeryId: record.bakeryId, pageId: record.page.id, channel: routed.channel, customerId, mid, from: echo ? 'bakery' : 'customer', text: body, at })) stored += 1
    }
  }
  return stored
}
