import { betterAuth } from 'better-auth'
import { mongodbAdapter } from '@better-auth/mongo-adapter'
import { nextCookies } from 'better-auth/next-js'
import { authGuards } from '@/lib/admin/authGuards'
import { facebookLoginOptions } from '@/lib/facebookLogin/config'
import { installFacebookMockFetch } from '@/lib/facebookLogin/fetch'
import { passwordReset } from '@/lib/passwordReset/plugin'
import { getWorkspaceConfig } from '@/lib/workspace/config'
import { getMongoClient, getMongoDb } from '@/lib/workspace/mongo'

function createAuth() {
  const config = getWorkspaceConfig()
  installFacebookMockFetch()
  const facebook = facebookLoginOptions()
  return getMongoClient().then(async (client) => {
    const db = await getMongoDb()
    return betterAuth({
      secret: config.authSecret,
      baseURL: config.authUrl,
      database: mongodbAdapter(db, { client }),
      emailAndPassword: { enabled: true },
      ...(facebook && { socialProviders: { facebook } }),
      account: {
        encryptOAuthTokens: true,
        accountLinking: {
          enabled: true,
          disableImplicitLinking: true,
        },
      },
      onAPIError: { errorURL: `${config.authUrl ?? ''}/sign-in` },
      // No session cookie cache: a copy in the browser would keep working for minutes after
      // DoughForge suspends an account or signs it out everywhere.
      ...authGuards(db),
      plugins: [passwordReset({ db }), nextCookies()],
    })
  })
}

type AuthInstance = Awaited<ReturnType<typeof createAuth>>

let authInstance: AuthInstance | null = null

export async function getAuth(): Promise<AuthInstance> {
  if (!authInstance) {
    authInstance = await createAuth()
  }
  return authInstance
}
