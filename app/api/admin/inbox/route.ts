import { plainNotFound } from '@/lib/admin/actions'
import { adminInbox } from '@/lib/adminInbox/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export const GET = adminInbox.list

export const POST = plainNotFound
export const PUT = plainNotFound
export const PATCH = plainNotFound
export const DELETE = plainNotFound
