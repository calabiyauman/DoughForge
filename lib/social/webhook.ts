import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { parseMeta } from '@/lib/connections/meta'
import { reconnectBy } from '@/lib/connections/reconnect'
import type { Connections } from '@/lib/connections/service'
import type { ConnectionRecord } from '@/lib/connections/types'
import { conversationKey, type Channel } from './store'

type Json = Record<string, unknown>
const object = (value: unknown): Json => value && typeof value === 'object' && !Array.isArray(value) ? value as Json : {}
const list = (value: unknown): Json[] => Array.isArray(value) ? value.map(object) : []
const text = (value: unknown): string => typeof value === 'string' ? value : ''
const id = (value: unknown): string => /^\d{1,30}$/.test(text(value)) ? text(value) : ''

export function signedByMeta(body: Buffer, header: string, secret: string): boolean {
  const given = /^sha256=([a-f0-9]{64})$/i.exec(header)?.[1]
  if (!given) return false
  return timingSafeEqual(Buffer.from(given, 'hex'), createHmac('sha256', secret).update(body).digest())
}

export function sameSecret(given: string, expected: string): boolean {
  const hash = (value: string) => createHash('sha256').update(value).digest()
  return !!expected && timingSafeEqual(hash(given), hash(expected))
}

export function messageText(message: Json, channel: Channel): string {
  const words = text(message.text).slice(0, 8_000)
  const kinds = list(message.attachments).map(entry => text(entry.type).replace(/[^a-z_]/g, '').slice(0, 20) || 'file').slice(0, 5)
  const app = channel === 'instagram' ? 'Instagram' : 'Messenger'
  const attached = kinds.length ? `[Sent ${kinds.join(', ')}. Open ${app} to view it.]` : ''
  if (!words && !attached && message.is_unsupported === true) return `[This message can only be viewed in ${app}.]`
  return [words, attached].filter(Boolean).join('\n')
}

export async function receiveMetaEvents(connections: Connections, raw: string): Promise<number> {
  const social = connections.social
  if (!social || connections.paused) return 0
  const payload = parseMeta(raw)
  const channel: Channel | null = payload.object === 'page' ? 'messenger' : payload.object === 'instagram' ? 'instagram' : null
  if (!channel) return 0
  let stored = 0
  const seen = new Map<string, ConnectionRecord | null>()
  for (const entry of list(payload.entry).slice(0, 100)) {
    const account = id(entry.id)
    if (!account) continue
    if (!seen.has(account)) seen.set(account, await (channel === 'messenger' ? connections.store.forPage(account) : connections.store.forInstagram(account)))
    const record = seen.get(account)
    if (!record?.page) continue
    const owned = channel === 'messenger' ? record.page.id === account : record.page.instagramId === account
    if (!owned || !record.page.messaging || record.status !== 'active' || reconnectBy(record).getTime() <= Date.now()) continue
    for (const event of list(entry.messaging).slice(0, 100)) {
      const message = object(event.message)
      const mid = text(message.mid).slice(0, 300)
      if (!mid) continue
      const sender = id(object(event.sender).id)
      const recipient = id(object(event.recipient).id)
      const echo = message.is_echo === true || sender === account
      const customerId = echo ? recipient : sender
      if (!customerId || (echo ? sender : recipient) !== account) continue
      if (message.is_deleted === true) {
        await social.forgetMessage(record.bakeryId, conversationKey(record.bakeryId, channel, customerId), mid)
        continue
      }
      const body = messageText(message, channel)
      if (!body) continue
      const stamp = Number(event.timestamp)
      const at = new Date(Number.isFinite(stamp) && stamp > 0 ? Math.min(stamp, Date.now()) : Date.now())
      if (await social.receive({ bakeryId: record.bakeryId, pageId: record.page.id, channel, customerId, mid, from: echo ? 'bakery' : 'customer', text: body, at })) stored += 1
    }
  }
  return stored
}
