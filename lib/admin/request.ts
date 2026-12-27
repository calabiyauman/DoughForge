import { WorkspaceError, WorkspaceForbiddenError } from '@/lib/workspace/errors'

export const ADMIN_HEADERS = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow' }

// The same plain answer for everyone who isn't the site owner, and for any wrong method.
export function plainNotFound(): Response {
  return new Response('Not found', { status: 404, headers: ADMIN_HEADERS })
}

// Browsers send these headers themselves, so another website can't fake them.
export function isSameOrigin(request: Request): boolean {
  const site = request.headers.get('sec-fetch-site')
  if (site && site !== 'same-origin') return false
  const origin = request.headers.get('origin')
  if (!origin) return false
  try {
    return new URL(origin).host === (request.headers.get('host') ?? new URL(request.url).host)
  } catch {
    return false
  }
}

// Stops reading at the limit, whatever length the request claims to have.
export async function readSmallJson(request: Request, maxBytes: number): Promise<unknown> {
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') throw new WorkspaceForbiddenError('Send this from DoughForge.')
  const tooLarge = () => new WorkspaceError(413, 'request_too_large', 'That’s too much text. Shorten it and try again.')
  if (Number(request.headers.get('content-length')) > maxBytes) throw tooLarge()
  const chunks: Uint8Array[] = []
  let size = 0
  const reader = request.body?.getReader()
  while (reader) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > maxBytes) {
      await reader.cancel()
      throw tooLarge()
    }
    chunks.push(value)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    return null
  }
}
