import type { BetterAuthOptions } from 'better-auth'
import { APIError, createAuthMiddleware, getOAuthState } from 'better-auth/api'
import type { Db } from 'mongodb'
import { openEarlyAccess } from '@/lib/earlyAccess/gate'
import { INVITE_HEADER } from './inviteLink'
import { inviteStore, isInviteOnly } from './invites'
import { isAccountSuspended } from './suspension'

type Env = Record<string, string | undefined>
type HookContext = { headers?: Headers; request?: Request } | null

async function sentInvite(context: HookContext): Promise<string | null> {
  const header = context?.headers?.get(INVITE_HEADER) ?? context?.request?.headers.get(INVITE_HEADER) ?? null
  if (header) return header
  const state = await getOAuthState().catch(() => null)
  return typeof state?.invite === 'string' ? state.invite : null
}

// Runs inside Better Auth, so every way of signing in or creating an account goes through
// it. If the database can't be read, these throw and nobody is let in.
export function authGuards(db: Db, env: Env = process.env) {
  const invites = inviteStore(db)
  const refusal = (token: string | null) => new APIError('FORBIDDEN', {
    message: token
      ? 'This invite link has expired or was already used. Ask DoughForge for a new one.'
      : `DoughForge is invite-only for now. Open the invite link we sent you${openEarlyAccess(env) ? ', or request early access on the home page' : ''}.`,
    code: 'INVITE_REQUIRED',
  })
  return {
    hooks: {
      // Better Auth looks the email up before it creates anyone, and says if it's taken. This
      // runs first, so without a working invite the answer is the same either way.
      before: createAuthMiddleware(async ({ path, body, headers, request }) => {
        if (path !== '/sign-up/email' || !isInviteOnly(env)) return
        const token = await sentInvite({ headers, request })
        const email = typeof body?.email === 'string' ? body.email : ''
        if (!await invites.isUsable(token, email)) throw refusal(token)
      }),
    },
    databaseHooks: {
      session: {
        create: {
          async before(session) {
            if (await isAccountSuspended(db, session.userId)) {
              throw new APIError('FORBIDDEN', { message: 'This account is suspended. Contact DoughForge if you think this is a mistake.', code: 'ACCOUNT_SUSPENDED' })
            }
          },
          // Catches a sign-in that was already under way when the account was suspended.
          async after(session, context) {
            if (context && await isAccountSuspended(db, session.userId)) await context.context.internalAdapter.deleteUserSessions(session.userId)
          },
        },
      },
      user: {
        create: {
          async before(user, context) {
            const token = await sentInvite(context)
            if (isInviteOnly(env)) {
              // Uses the link up. Checked again here because someone else may have just used it.
              if (await invites.claim(token, user.email)) return
              throw refusal(token)
            }
            // Sign-up is open, so a bad link must not stop anyone. A good one still records who joined.
            if (token) await invites.claim(token, user.email).catch(() => false)
          },
          async after(user, context) {
            await invites.join(await sentInvite(context), user.email, user.id).catch(() => console.error('An invite was used but not recorded.'))
          },
        },
      },
    },
  } satisfies Pick<BetterAuthOptions, 'databaseHooks' | 'hooks'>
}
