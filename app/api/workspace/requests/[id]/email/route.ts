import { NextResponse } from 'next/server'
import { orderEmails } from '@/lib/orderEmail/server'
import { previewOrderEmail, sendOrderEmail } from '@/lib/orderEmail/service'
import { EMAIL_KINDS, type EmailKind } from '@/lib/orderEmail/types'
import { WorkspaceValidationError } from '@/lib/workspace/errors'
import { readJsonBody, workspaceErrorResponse } from '@/lib/workspace/http'
import { getMongoWorkspaceStore } from '@/lib/workspace/mongoStore'
import { requireWorkspaceActor } from '@/lib/workspace/session'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Context = { params: { id: string } }

function parseKind(value: unknown): EmailKind {
  const kind = EMAIL_KINDS.find(entry => entry === value)
  if (!kind) throw new WorkspaceValidationError(['Choose the confirmed or ready email.'])
  return kind
}

export async function GET(request: Request, { params }: Context) {
  try {
    const actor = await requireWorkspaceActor()
    const kind = parseKind(new URL(request.url).searchParams.get('kind'))
    const preview = await previewOrderEmail(await getMongoWorkspaceStore(), actor, await orderEmails(), { orderId: params.id, kind })
    return NextResponse.json({ preview }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}

// Only the order, the kind and the reviewed fingerprint are read. A recipient,
// subject or text in the body is ignored.
export async function POST(request: Request, { params }: Context) {
  try {
    const actor = await requireWorkspaceActor()
    const body = (await readJsonBody(request, 4_096) ?? {}) as Record<string, unknown>
    const kind = parseKind(body.kind)
    const email = await sendOrderEmail(await getMongoWorkspaceStore(), actor, await orderEmails(), { orderId: params.id, kind }, {
      fingerprint: body.fingerprint, acceptDuplicate: body.acceptDuplicate,
    })
    return NextResponse.json({ email })
  } catch (error) {
    return workspaceErrorResponse(error)
  }
}
