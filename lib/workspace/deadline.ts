import { WorkspaceError } from '@/lib/workspace/errors'

// Vercel stops most of our pages and routes at 10 seconds with a page nobody can use.
export const DATABASE_DEADLINE_MS = 8_000

export class DeadlineError extends Error {
  constructor() {
    super('The database took too long to answer.')
    this.name = 'DeadlineError'
  }
}

// The work isn't cancelled, so a write may still finish after this gives up on it.
export async function withDeadline<T>(work: Promise<T>, ms = DATABASE_DEADLINE_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      work,
      new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(new DeadlineError()), ms) }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

// For public forms. Answers in time with words a visitor can use, whatever went wrong.
export async function orUnavailable<T>(message: string, work: () => Promise<T>, ms = DATABASE_DEADLINE_MS): Promise<T> {
  try {
    return await withDeadline(work(), ms)
  } catch (error) {
    if (error instanceof WorkspaceError) throw error
    // The name only: a database error can quote the record it was given.
    console.error('Storage failed:', error instanceof Error ? error.name : 'unknown error')
    throw new WorkspaceError(503, 'storage_unavailable', message)
  }
}
