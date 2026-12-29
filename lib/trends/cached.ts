import { collectTrends } from './collect'
import type { TrendsPayload } from './types'

const KEEP_MS = 60 * 60_000
let cached: { at: number; payload: Promise<TrendsPayload> } | null = null

// One shared reading per server, so several questions don't each fetch every source.
export async function cachedTrends(waitMs = 12_000): Promise<TrendsPayload | null> {
  if (!cached || Date.now() - cached.at > KEEP_MS) {
    const payload = collectTrends({ now: new Date() })
    cached = { at: Date.now(), payload }
    payload.then(result => {
      if (!result.rows.some(row => row.views || row.social)) cached = null
    }, () => { cached = null })
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), waitMs) })
  try {
    return await Promise.race([cached.payload.catch(() => null), late])
  } finally {
    clearTimeout(timer)
  }
}
