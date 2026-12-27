import { setTimeout as wait } from 'node:timers/promises'
import type { BetterAuthPlugin } from 'better-auth'
import { APIError, createAuthMiddleware } from 'better-auth/api'
import type { Db } from 'mongodb'
import { resendProvider, type EmailProvider } from '@/lib/orderEmail/resend'
import { counted } from '@/lib/siteEmail'
import { passwordResetConfig } from './config'
import { composeResetEmail } from './email'
import { resetLimits } from './limits'
import { RESET_MINUTES, resetLink } from './resetLink'

type Env = Record<string, string | undefined>

// Sending takes longer than finding no account. Every answer waits at least this long, so
// the time doesn't show which one happened. Next.js 14 has no supported way to finish work
// after the answer, so the email is sent before it.
const MINIMUM_ANSWER_MS = 2_000

const tooMany = (message: string) => new APIError('TOO_MANY_REQUESTS', { message, code: 'TOO_MANY_REQUESTS' })

// Vercel sets this header itself, so a visitor can't choose it.
function connection(headers: Headers | undefined): string {
  return headers?.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown'
}

// Better Auth makes, stores, checks and uses up the tokens. This adds the email, the shared
// limits and the off switch. It runs inside Better Auth, so calling its API directly
// doesn't get around any of it.
export function passwordReset({ db, env = process.env, provider = resendProvider, minimumAnswerMs = MINIMUM_ANSWER_MS }: {
  db: Db
  env?: Env
  provider?: (apiKey: string) => EmailProvider
  minimumAnswerMs?: number
}) {
  const limits = resetLimits(db, env.BETTER_AUTH_SECRET?.trim() ?? '')
  const started = new WeakMap<Request, number>()

  function requireOpen() {
    if (!passwordResetConfig(env)) {
      throw new APIError('SERVICE_UNAVAILABLE', { message: 'Password reset isn’t available right now. Nothing was sent or changed.', code: 'PASSWORD_RESET_UNAVAILABLE' })
    }
  }

  return {
    id: 'doughforge-password-reset',
    init: ({ adapter }) => ({
      options: {
        // Only a hash of each token is stored.
        verification: { storeIdentifier: { default: 'plain', overrides: { 'reset-password:': 'hashed' } } },
        emailAndPassword: {
          enabled: true,
          resetPasswordTokenExpiresIn: RESET_MINUTES * 60,
          revokeSessionsOnPasswordReset: true,
          async sendResetPassword({ user, token }) {
            const config = passwordResetConfig(env)
            if (!config) return
            const result = await counted(db, provider(config.apiKey)).send(composeResetEmail({ from: config.from, to: user.email, link: resetLink(config.origin, token) }))
            // The visitor gets the usual answer, because a different one would show that the
            // account exists. The log has no address or link.
            switch (result.state) {
              case 'sent': return
              case 'failed': return console.error('A password reset email was not sent. Reason:', result.failure)
              case 'unknown': return console.error('A password reset email may not have been sent.')
              default: {
                const exhaustive: never = result
                return exhaustive
              }
            }
          },
          // Any other link this person asked for stops working too.
          async onPasswordReset({ user }) {
            await adapter.deleteMany({ model: 'verification', where: [{ field: 'value', value: user.id }] })
              .catch(() => console.error('A password was reset, but older reset links were not removed. They expire within the hour.'))
          },
        },
      },
    }),
    hooks: {
      before: [{
        matcher: ({ path }) => path === '/request-password-reset',
        handler: createAuthMiddleware(async ({ request, headers, body }) => {
          requireOpen()
          if (request) started.set(request, Date.now())
          if (!await limits.take('connection', connection(headers))) throw tooMany('Too many reset requests from your connection. Try again in an hour.')
          // Counted before anyone looks for an account, so this doesn't show whether there is one.
          const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : ''
          if (email && !await limits.take('address', email)) throw tooMany('Too many reset requests for this email. Use the newest link we sent, or try again in an hour.')
        }),
      }, {
        matcher: ({ path }) => path === '/reset-password',
        handler: createAuthMiddleware(async ({ headers }) => {
          requireOpen()
          if (!await limits.take('attempt', connection(headers))) throw tooMany('Too many tries from your connection. Your password wasn’t changed. Try again in an hour.')
        }),
      }, {
        // Better Auth's own link carries the token in the address. Ours doesn't, so this stays closed.
        matcher: ({ path }) => path === '/reset-password/:token',
        handler: createAuthMiddleware(async () => { throw new APIError('NOT_FOUND') }),
      }],
      after: [{
        matcher: ({ path }) => path === '/request-password-reset',
        handler: createAuthMiddleware(async ({ request }) => {
          const start = request && started.get(request)
          if (start) await wait(Math.max(0, start + minimumAnswerMs - Date.now()))
        }),
      }],
    },
  } satisfies BetterAuthPlugin
}
