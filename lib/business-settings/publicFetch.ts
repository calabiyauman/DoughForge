import { lookup } from 'node:dns/promises'
import { request as httpsRequest, type RequestOptions } from 'node:https'
import type { ClientRequest, IncomingMessage } from 'node:http'
import { BlockList, isIP } from 'node:net'
import { pipeline, type Readable } from 'node:stream'
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib'
import { FetchError, publicUrl } from './publicUrl'

// Reads one public web page on behalf of a bakery. The address comes from a user, so every
// step assumes it is trying to reach something private:
// - https on the usual port, a real domain name, no username or password
// - every address the name resolves to must be public, and the connection goes to the address
//   that was checked, not to the name, so a second lookup can't swap it
// - a redirect is handed back to the caller, who checks it from the start
// - one short time limit, one size limit, no cookies, nothing forwarded from the user

export const PRODUCT = 'DoughForge'
export const USER_AGENT = `${PRODUCT}/1.0 (reads a bakery's own website when its owner asks)`
export const MAX_BYTES = 2_000_000
const REQUEST_TIMEOUT = 6_000

// Only for tests: a stand-in name lookup and connection. The checks are the same.
export interface Network {
  resolve(hostname: string): Promise<string[]>
  request(options: RequestOptions, onResponse: (response: IncomingMessage) => void): ClientRequest
}

export const publicNetwork: Network = {
  resolve: async hostname => (await lookup(hostname, { all: true, verbatim: true })).map(({ address }) => address),
  request: httpsRequest,
}

const reserved = new BlockList()
for (const [network, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.31.196.0', 24], ['192.52.193.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['192.175.48.0', 24],
  ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
  // Azure's internal service address. It sits in a public range.
  ['168.63.129.16', 32],
] as const) reserved.addSubnet(network, prefix, 'ipv4')
for (const [network, prefix] of [
  // Inside the public range, but special: protocol use and Teredo, documentation, and 6to4, which can wrap a private IPv4 address.
  ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['2620:4f:8000::', 48], ['3fff::', 20],
] as const) reserved.addSubnet(network, prefix, 'ipv6')
const globalUnicast = new BlockList()
globalUnicast.addSubnet('2000::', 3, 'ipv6')

export function isPublicAddress(address: string): boolean {
  switch (isIP(address)) {
    case 4: return !reserved.check(address, 'ipv4')
    // Everything else in IPv6 is refused: loopback, link-local, private, multicast, and IPv4 written as IPv6.
    case 6: return !address.includes('%') && !address.includes('.') && globalUnicast.check(address, 'ipv6') && !reserved.check(address, 'ipv6')
    default: return false
  }
}

// Settles as soon as time runs out, even if the work can't be interrupted.
function within<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const stop = () => reject(new FetchError('unreachable'))
    if (signal.aborted) stop()
    signal.addEventListener('abort', stop, { once: true })
    work.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop))
  })
}

async function checkedAddress(network: Network, hostname: string, signal: AbortSignal): Promise<string> {
  const addresses = await within(network.resolve(hostname), signal)
  // One private address among public ones is enough to refuse the site.
  if (!addresses.length || !addresses.every(isPublicAddress)) throw new FetchError('unreachable')
  return addresses.find(address => isIP(address) === 4) ?? addresses[0]
}

function connect(network: Network, url: URL, address: string, signal: AbortSignal): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    const request = network.request({
      // The checked address, so no second lookup happens. The certificate must still match the name.
      host: address, servername: url.hostname, port: 443, method: 'GET', path: url.pathname + url.search,
      agent: false, signal, maxHeaderSize: 16_384, rejectUnauthorized: true,
      headers: { Host: url.hostname, 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml;q=0.9,text/plain;q=0.5', 'Accept-Encoding': 'gzip, identity;q=0.5', Connection: 'close' },
    }, resolve)
    // Stays for the life of the request, so a late error can't go unhandled.
    request.on('error', reject)
    request.end()
  })
}

function unpacked(response: IncomingMessage): Readable {
  const ignore = () => undefined
  switch (response.headers['content-encoding']?.trim().toLowerCase() || 'identity') {
    case 'identity': return response
    case 'gzip':
    case 'x-gzip': return pipeline(response, createGunzip(), ignore)
    case 'deflate': return pipeline(response, createInflate(), ignore)
    case 'br': return pipeline(response, createBrotliDecompress(), ignore)
    default: throw new FetchError('not-a-page')
  }
}

// Counts unpacked bytes, so a small file that expands enormously stops at the same limit.
async function readUpTo(stream: Readable, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of stream) {
    chunks.push(chunk as Buffer)
    size += (chunk as Buffer).length
    if (size >= limit) break
  }
  return Buffer.concat(chunks).subarray(0, limit)
}

function decode(body: Buffer, contentType: string): string {
  const charset = /charset\s*=\s*["']?([\w-]{1,40})/i
  const name = (charset.exec(contentType) ?? charset.exec(body.subarray(0, 1024).toString('latin1')))?.[1] ?? 'utf-8'
  try { return new TextDecoder(name).decode(body) } catch { return new TextDecoder().decode(body) }
}

export type PublicReply =
  | { kind: 'page'; text: string }
  | { kind: 'redirect'; to: string }
  | { kind: 'status'; status: number }

export async function readPublicUrl(network: Network, input: URL, expect: 'html' | 'text', deadline: AbortSignal): Promise<PublicReply> {
  const url = publicUrl(input)
  const signal = AbortSignal.any([deadline, AbortSignal.timeout(REQUEST_TIMEOUT)])
  let response: IncomingMessage | undefined
  try {
    const address = await checkedAddress(network, url.hostname, signal)
    response = await within(connect(network, url, address, signal), signal)
    const { statusCode: status = 0, headers } = response
    if ([301, 302, 303, 307, 308].includes(status)) return { kind: 'redirect', to: headers.location ?? '' }
    if (status !== 200) return { kind: 'status', status }
    const type = headers['content-type'] ?? ''
    if (expect === 'html' && !/^\s*(?:text\/html|application\/xhtml\+xml)\s*(?:;|$)/i.test(type)) throw new FetchError('not-a-page')
    return { kind: 'page', text: decode(await within(readUpTo(unpacked(response), MAX_BYTES), signal), type) }
  } catch (error) {
    // Refused, missing, private, slow and broken all look the same from outside.
    throw error instanceof FetchError ? error : new FetchError('unreachable')
  } finally {
    response?.destroy()
  }
}
