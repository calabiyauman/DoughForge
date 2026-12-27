import type { BookedDemo, DemoView, OpenTimes } from '@/lib/demoBooking/types'

interface Replies {
  times: OpenTimes
  'other-times': OpenTimes
  book: BookedDemo
  move: BookedDemo
  ask: { asked: true }
  view: { demo: DemoView }
  cancel: { demo: DemoView }
}

export class DemoRequestError extends Error {
  constructor(message: string, readonly code: string) {
    super(message)
  }
}

export async function demoRequest<Action extends keyof Replies>(action: Action, token: string, details: Record<string, string> = {}): Promise<Replies[Action]> {
  let response: Response
  let body
  try {
    response = await fetch('/api/demo', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', body: JSON.stringify({ ...details, action, token }),
    })
    body = await response.json()
  } catch {
    throw new DemoRequestError('We couldn’t confirm that. Check your connection and try again.', 'offline')
  }
  if (!response.ok) throw new DemoRequestError(body.error || 'Something went wrong. Please try again.', body.code || '')
  return body
}

export const visitorTimeZone = () => new Intl.DateTimeFormat().resolvedOptions().timeZone
export const errorText = (error: unknown) => error instanceof DemoRequestError ? error.message : 'Something went wrong. Please try again.'
