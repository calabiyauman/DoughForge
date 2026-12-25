import { betterAuth } from 'better-auth'
import { mongodbAdapter } from '@better-auth/mongo-adapter'
import { nextCookies } from 'better-auth/next-js'
import { getWorkspaceConfig } from '@/lib/workspace/config'
import { getMongoClient, getMongoDb } from '@/lib/workspace/mongo'

function createAuth() {
  const config = getWorkspaceConfig()
  return getMongoClient().then(async (client) => {
    const db = await getMongoDb()
    return betterAuth({
      secret: config.authSecret,
      baseURL: config.authUrl,
      database: mongodbAdapter(db, { client }),
      emailAndPassword: { enabled: true },
      session: {
        cookieCache: { enabled: true, maxAge: 5 * 60 },
      },
      plugins: [nextCookies()],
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
