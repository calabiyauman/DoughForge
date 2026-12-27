import { adminActions, plainNotFound } from '@/lib/admin/actions'
import { adminDb } from '@/lib/admin/database'
import { getAuth } from '@/lib/auth'
import { earlyAccessStore } from '@/lib/earlyAccess/store'
import { getWorkspaceActor } from '@/lib/workspace/session'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const POST = adminActions({ actor: getWorkspaceActor, auth: getAuth, db: adminDb, earlyAccess: earlyAccessStore })

export const GET = plainNotFound
export const PUT = plainNotFound
export const PATCH = plainNotFound
export const DELETE = plainNotFound
