import type { MemoryWorkspaceStore } from '@/lib/workspace/memoryStore'
import type { OrderEmailRecord } from './types'

export type EmailChange = Partial<Pick<OrderEmailRecord, 'state' | 'failure' | 'messageId'>>

export interface OrderEmailLog {
  list(bakeryId: string): Promise<OrderEmailRecord[]>
  find(bakeryId: string, id: string): Promise<OrderEmailRecord | null>
  // Starts one try. False when someone else already has this email.
  claim(record: OrderEmailRecord, previous: OrderEmailRecord | null): Promise<boolean>
  // False when the record is gone or a newer try owns it.
  update(record: OrderEmailRecord, change: EmailChange): Promise<boolean>
  // Counts one try against the bakery's UTC day.
  takeSend(bakeryId: string, limit: number): Promise<boolean>
}

export function emailDay(bakeryId: string) {
  const day = new Date().toISOString().slice(0, 10)
  return { _id: `${bakeryId}:${day}`, expiresAt: new Date(Date.parse(day) + 2 * 86_400_000) }
}

// Test counterpart of mongoEmailLog. Pass the workspace store so deleting or
// restoring a bakery clears its email records too.
export class MemoryEmailLog implements OrderEmailLog {
  readonly rows = new Map<string, OrderEmailRecord>()
  private counts = new Map<string, { bakeryId: string; count: number }>()

  constructor(store?: MemoryWorkspaceStore) {
    store?.onTenantPurge.push(bakeryId => {
      for (const records of [this.rows, this.counts] as Array<Map<string, { bakeryId: string }>>) {
        for (const [key, record] of records) if (record.bakeryId === bakeryId) records.delete(key)
      }
    })
  }

  async list(bakeryId: string) {
    return structuredClone([...this.rows.values()].filter(row => row.bakeryId === bakeryId))
  }

  async find(bakeryId: string, id: string) {
    const row = this.rows.get(id)
    return row?.bakeryId === bakeryId ? structuredClone(row) : null
  }

  async claim(record: OrderEmailRecord, previous: OrderEmailRecord | null) {
    const row = this.rows.get(record._id)
    if (previous ? row?.attempt !== previous.attempt || row.bakeryId !== previous.bakeryId : row) return false
    this.rows.set(record._id, structuredClone(record))
    return true
  }

  async update({ _id, bakeryId, attempt }: OrderEmailRecord, change: EmailChange) {
    const row = this.rows.get(_id)
    if (row?.bakeryId !== bakeryId || row.attempt !== attempt) return false
    this.rows.set(_id, { ...row, ...change, updatedAt: new Date() })
    return true
  }

  async takeSend(bakeryId: string, limit: number) {
    const { _id } = emailDay(bakeryId)
    const count = (this.counts.get(_id)?.count ?? 0) + 1
    this.counts.set(_id, { bakeryId, count })
    return count <= limit
  }
}
