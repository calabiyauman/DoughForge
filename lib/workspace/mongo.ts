import { MongoClient, type Db } from 'mongodb'
import { getWorkspaceConfig } from '@/lib/workspace/config'
import { normalizeMongoUri } from '@/lib/workspace/mongoUri'

declare global {
  // eslint-disable-next-line no-var
  var doughforgeMongoClient: MongoClient | undefined
}

export { normalizeMongoUri } from '@/lib/workspace/mongoUri'

export async function getMongoClient(): Promise<MongoClient> {
  const config = getWorkspaceConfig()
  if (!global.doughforgeMongoClient) {
    // Reuse one client across warm serverless invocations. Pool size stays small
    // because each Vercel instance keeps its own connections.
    // Local replica sets can reject the invalid write-concern mode "major" after a
    // successful write. Rewrite that mode in memory to "majority" and never log the URI.
    global.doughforgeMongoClient = new MongoClient(normalizeMongoUri(config.mongodbUri), {
      maxPoolSize: 5,
      minPoolSize: 0,
      maxIdleTimeMS: 20_000,
    })
  }
  return global.doughforgeMongoClient
}

export async function getMongoDb(): Promise<Db> {
  const config = getWorkspaceConfig()
  const client = await getMongoClient()
  return client.db(config.mongodbDb)
}
