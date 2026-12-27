export class InboxRequestError extends Error {
  // Empty when we never got an answer, so a change may or may not have happened.
  constructor(message: string, readonly code: string) {
    super(message)
  }
}

export async function inboxRequest<T>(path: string, change?: { method: 'PATCH' | 'POST'; body: unknown }): Promise<T> {
  let response: Response
  let payload: unknown
  try {
    response = await fetch(`/api/admin/inbox${path}`, {
      cache: 'no-store',
      ...(change && { method: change.method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(change.body) }),
    })
    payload = response.headers.get('content-type')?.includes('application/json') ? await response.json() : null
  } catch {
    throw new InboxRequestError('We couldn’t reach DoughForge. Check your connection and try again.', '')
  }
  if (response.ok && payload) return payload as T
  if (payload && typeof payload === 'object' && 'error' in payload && 'code' in payload) {
    throw new InboxRequestError(String(payload.error), String(payload.code))
  }
  if (response.status === 404) throw new InboxRequestError('You may have been signed out. Reload the page.', 'signed-out')
  throw new InboxRequestError('DoughForge didn’t answer properly. Try again.', '')
}
