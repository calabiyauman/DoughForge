import { createHmac } from 'node:crypto'
import { WorkspaceError } from '@/lib/workspace/errors'

export const PRIVATE_HEADERS = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }

export async function readOwnJson(request: Request): Promise<unknown> {
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json' || request.headers.get('sec-fetch-site') === 'cross-site') {
    throw new WorkspaceError(403, 'forbidden', 'Use the form on the DoughForge website.')
  }
  const text = await request.text()
  if (text.length > 8_192) throw new WorkspaceError(413, 'request_too_large', 'That’s too much text. Shorten your answers and try again.')
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

// Vercel sets this header itself, so a visitor can't choose it. The address is never stored.
export function visitorKey(request: Request, secret: string): string {
  const address = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown'
  return createHmac('sha256', secret).update(`early-access:${address}`).digest('hex')
}
