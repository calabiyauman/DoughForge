export function isSuccessfulWriteConcernQuirk(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const candidate = error as { code?: number; errorResponse?: { ok?: number } }
  return candidate.code === 79 && candidate.errorResponse?.ok === 1
}

// Positions already taken in an unordered insert, or null when anything else went wrong.
export function duplicateInsertIndexes(error: unknown): Set<number> | null {
  if (!error || typeof error !== 'object' || !('writeErrors' in error)) return null
  const { writeErrors } = error as { writeErrors: unknown }
  const errors = (Array.isArray(writeErrors) ? writeErrors : [writeErrors]) as Array<{ code?: number; index?: number }>
  if (!errors.length || errors.some(entry => entry?.code !== 11000 || typeof entry.index !== 'number')) return null
  return new Set(errors.map(entry => entry.index as number))
}

export async function ignoreSuccessfulWriteConcern<T>(pending: Promise<T>, fallback: T): Promise<T> {
  try {
    return await pending
  } catch (error) {
    if (isSuccessfulWriteConcernQuirk(error)) return fallback
    throw error
  }
}

export async function completeWrite<T>(pending: Promise<T>): Promise<void> {
  await ignoreSuccessfulWriteConcern(pending, undefined as T)
}
