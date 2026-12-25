import { MongoClient, type Db } from 'mongodb'
import { getWorkspaceConfig } from '@/lib/workspace/config'

declare global {
  // eslint-disable-next-line no-var
  var doughforgeMongoClient: MongoClient | undefined
}

export async function getMongoClient(): Promise<MongoClient> {
  const config = getWorkspaceConfig()
  if (!global.doughforgeMongoClient) {
    // Reuse one client across warm serverless invocations. Pool size stays small
    // because each Vercel instance keeps its own connections.
    global.doughforgeMongoClient = new MongoClient(config.mongodbUri, {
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
