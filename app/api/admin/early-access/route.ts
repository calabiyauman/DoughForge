import { plainNotFound } from '@/lib/admin/request'
import { manageEarlyAccess } from '@/lib/earlyAccess/handlers'
import { earlyAccessStore } from '@/lib/earlyAccess/store'
import { getWorkspaceActor } from '@/lib/workspace/session'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const owner = manageEarlyAccess({ env: process.env, actor: getWorkspaceActor, store: earlyAccessStore })

export const GET = owner.exportCsv
export const DELETE = owner.remove
export const POST = plainNotFound
export const PUT = plainNotFound
export const PATCH = plainNotFound
