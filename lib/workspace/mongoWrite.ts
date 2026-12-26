export function isSuccessfulWriteConcernQuirk(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const candidate = error as { code?: number; errorResponse?: { ok?: number } }
  return candidate.code === 79 && candidate.errorResponse?.ok === 1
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
