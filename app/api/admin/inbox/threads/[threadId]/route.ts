import { plainNotFound } from '@/lib/admin/actions'
import { adminInbox } from '@/lib/adminInbox/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Context = { params: { threadId: string } }

export async function GET(request: Request, { params }: Context) {
  return adminInbox.thread(request, params.threadId)
}

export async function PATCH(request: Request, { params }: Context) {
  return adminInbox.update(request, params.threadId)
}

export const POST = plainNotFound
export const PUT = plainNotFound
export const DELETE = plainNotFound
