import { unsubscribe } from '@/lib/earlyAccess/handlers'
import { earlyAccessStore } from '@/lib/earlyAccess/store'
import { getMongoDb } from '@/lib/workspace/mongo'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const POST = unsubscribe({
  env: process.env,
  db: async () => {
    // Makes the index that clears old rate limits.
    await earlyAccessStore()
    return getMongoDb()
  },
})
