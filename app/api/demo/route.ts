import type { Db } from 'mongodb'
import { demoBooking } from '@/lib/demoBooking/handlers'
import { demoDb } from '@/lib/demoBooking/store'
import { earlyAccessStore } from '@/lib/earlyAccess/store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Opening the early access store makes the index that clears old rate limits.
async function db(): Promise<Db> {
  const [database] = await Promise.all([demoDb(), earlyAccessStore()])
  return database
}

export const POST = demoBooking({ env: process.env, db })
