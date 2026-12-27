import { adminDb } from '@/lib/admin/database'
import { plainNotFound } from '@/lib/admin/request'
import { exportMarketingList } from '@/lib/earlyAccess/handlers'
import { earlyAccessStore } from '@/lib/earlyAccess/store'
import { getWorkspaceActor } from '@/lib/workspace/session'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const GET = exportMarketingList({ env: process.env, actor: getWorkspaceActor, store: earlyAccessStore, db: adminDb })

export const POST = plainNotFound
export const PUT = plainNotFound
export const PATCH = plainNotFound
export const DELETE = plainNotFound
