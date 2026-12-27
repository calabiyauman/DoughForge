import { EARLY_ACCESS_CONTACT } from '@/lib/earlyAccess/contact'
import { requestEarlyAccess } from '@/lib/earlyAccess/handlers'
import { earlyAccessStore } from '@/lib/earlyAccess/store'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { recordEarlyAccessAnalyticsEvent } from '@/lib/workspace/service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const POST = requestEarlyAccess({
  env: process.env,
  contact: EARLY_ACCESS_CONTACT,
  store: earlyAccessStore,
  count: async () => recordEarlyAccessAnalyticsEvent(await getMongoWorkspaceStore()),
})
