// The rules for a website address typed by a user. No Node modules here, because the public
// demo bundles code that checks addresses. publicFetch.ts checks where the address leads.

// Carries no detail. What went wrong inside a network must not reach the user or a log.
export class FetchError extends Error {
  constructor(readonly kind: 'address' | 'unreachable' | 'not-a-page') {
    super('That page could not be read.')
    this.name = 'FetchError'
  }
}

const PRIVATE_NAME = /\.(?:local|localhost|localdomain|internal|intranet|private|corp|home|lan|arpa|test|example|invalid|onion)$/

/** @throws FetchError when the address can't be a public website. */
export function publicUrl(input: string | URL, base?: URL): URL {
  let url: URL
  try { url = new URL(input, base) } catch { throw new FetchError('address') }
  if (url.protocol === 'http:' && !url.port) url.protocol = 'https:'
  const { hostname } = url
  // The URL parser has already turned forms such as 0x7f.1 or 2130706433 into a plain IP address,
  // and no IP address ends in a name that starts with a letter.
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.href.length > 2000 || hostname.length > 253
    || !/^(?:[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/.test(hostname) || PRIVATE_NAME.test(hostname)) throw new FetchError('address')
  url.hash = ''
  return url
}
