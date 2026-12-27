import { isAPIError } from 'better-auth/api'
import type { Db } from 'mongodb'
import type { getAuth } from '@/lib/auth'
import { WorkspaceError, WorkspaceForbiddenError } from '@/lib/workspace/errors'

export type Auth = Awaited<ReturnType<typeof getAuth>>

export const PASSWORD_TRIES = 5
const WINDOW_MS = 15 * 60_000

type Counter = { _id: string; count: number; expiresAt: Date }

// Better Auth checks the password against the person's current session. Each try is counted
// in the database before it's checked, so parallel requests can't get extra guesses.
export async function confirmPassword(auth: Auth, db: Db, userId: string, headers: Headers, password: string): Promise<void> {
  const limits = db.collection<Counter>('adminLimits')
  const end = (Math.floor(Date.now() / WINDOW_MS) + 1) * WINDOW_MS
  const _id = `password:${userId}:${end}`
  const count = () => limits.findOneAndUpdate(
    { _id }, { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(end) } }, { upsert: true, returnDocument: 'after' }
  )
  // Two first tries can both try to add the counter. The loser adds to it instead.
  const counter = await count().catch(error => {
    if ((error as { code?: number })?.code !== 11000) throw error
    return count()
  })
  if ((counter?.count ?? Infinity) > PASSWORD_TRIES) {
    throw new WorkspaceError(429, 'too_many_requests', 'Too many wrong passwords. Nothing was changed. Try again in 15 minutes.')
  }
  try {
    await auth.api.verifyPassword({ body: { password }, headers })
  } catch (error) {
    if (isAPIError(error)) throw new WorkspaceForbiddenError('That password isn’t right. Nothing was changed.')
    throw error
  }
  await limits.updateOne({ _id }, { $inc: { count: -1 } })
}
