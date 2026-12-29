import { INVITE_HEADER, isInviteToken } from '@/lib/admin/inviteLink'
import { inviteStore } from '@/lib/admin/invites'
import { PRIVATE_HEADERS } from '@/lib/earlyAccess/request'
import { isWorkspaceConfigured } from '@/lib/workspace/config'
import { getMongoDb } from '@/lib/workspace/mongo'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Fills in the sign-up form for whoever holds a working invite link. Nothing is used up here.
export async function POST(request: Request) {
  const reply = (invitee: { name: string; email: string; bakeryName: string } | null, status = 200) =>
    Response.json({ invitee }, { status, headers: PRIVATE_HEADERS })
  if (request.headers.get('sec-fetch-site') === 'cross-site') return reply(null, 403)
  const token = request.headers.get(INVITE_HEADER)
  if (!isInviteToken(token) || !isWorkspaceConfigured()) return reply(null)
  try {
    return reply(await inviteStore(await getMongoDb()).inviteeFor(token))
  } catch {
    // The form still works without these details.
    return reply(null)
  }
}
