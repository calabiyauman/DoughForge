import { facebookMockOrigin } from './config'

const facebookHosts = ['graph.facebook.com', 'www.facebook.com', 'facebook.com']

export function rewriteFacebookOAuthUrl(url: string, env: Record<string, string | undefined> = process.env): string {
  const mock = facebookMockOrigin(env)
  if (!mock) return url
  try {
    const parsed = new URL(url)
    if (parsed.hostname !== 'www.facebook.com' && parsed.hostname !== 'facebook.com') return url
    return new URL(`${parsed.pathname}${parsed.search}${parsed.hash}`, mock).href
  } catch {
    return url
  }
}

// Better Auth sends the browser to facebook.com. A local invented Meta can only
// stand in if that address is rewritten before the browser leaves DoughForge.
export async function rewriteFacebookAuthResponse(response: Response, env: Record<string, string | undefined> = process.env): Promise<Response> {
  if (!facebookMockOrigin(env)) return response
  const headers = new Headers(response.headers)
  headers.delete('content-length')
  const location = headers.get('location')
  if (location) headers.set('location', rewriteFacebookOAuthUrl(location, env))
  const type = headers.get('content-type') ?? ''
  if (!type.includes('application/json')) {
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
  }
  const text = await response.text()
  try {
    const body = JSON.parse(text) as { url?: unknown }
    if (typeof body.url === 'string') body.url = rewriteFacebookOAuthUrl(body.url, env)
    return new Response(JSON.stringify(body), { status: response.status, statusText: response.statusText, headers })
  } catch {
    return new Response(text, { status: response.status, statusText: response.statusText, headers })
  }
}

export function facebookFetch(send: typeof fetch = fetch, env: Record<string, string | undefined> = process.env): typeof fetch {
  const mock = facebookMockOrigin(env)
  if (!mock) return send
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    if (facebookHosts.includes(url.hostname)) {
      const rewritten = new URL(url.pathname + url.search, mock)
      return send(rewritten, init)
    }
    return send(input, init)
  }) as typeof fetch
}

const facebookMockFetch = Symbol.for('doughforge.facebookMockFetch')

// Better Auth talks to Facebook with the global fetch. Rewrite those calls only for a local mock.
// Next.js can replace fetch after startup, so this wraps whatever fetch is current.
export function installFacebookMockFetch(env: Record<string, string | undefined> = process.env) {
  if (!facebookMockOrigin(env)) return
  if ((globalThis.fetch as typeof fetch & { [facebookMockFetch]?: boolean })[facebookMockFetch]) return
  const wrapped = facebookFetch(globalThis.fetch.bind(globalThis), env) as typeof fetch & { [facebookMockFetch]?: boolean }
  wrapped[facebookMockFetch] = true
  globalThis.fetch = wrapped
}
