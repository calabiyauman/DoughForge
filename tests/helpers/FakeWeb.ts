import { createServer, request as httpRequest, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { RequestOptions } from 'node:https'
import type { AddressInfo } from 'node:net'
import type { Network } from '../../lib/business-settings/publicFetch'

type Handler = (request: IncomingMessage, response: ServerResponse) => void
type Reply = string | Handler

export const PUBLIC = '93.184.216.34'

export const html = (body: string): Handler => (_request, response) => { response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(body) }
export const redirect = (to: string, status = 302): Handler => (_request, response) => { response.writeHead(status, { Location: to }).end() }
export const answer = (status: number, body = '', headers: Record<string, string> = {}): Handler => (_request, response) => { response.writeHead(status, headers).end(body) }

// Real HTTP to a server on this computer. The importer's own code makes the request; only the
// name lookup and the last hop are replaced, so every check still runs as it does in production.
export class FakeWeb {
  // Pages by host and path, such as "flourhouse.com/contact".
  readonly pages: Record<string, Reply> = {}
  // Addresses by host. A list of lists gives each lookup its own answer, the last one repeating.
  readonly addresses: Record<string, string[] | string[][]> = {}
  readonly lookups: string[] = []
  readonly dialled: RequestOptions[] = []
  readonly visited: string[] = []
  readonly headers: IncomingMessage['headers'][] = []
  private server: Server | undefined

  async start() {
    this.server = createServer((request, response) => {
      const path = `${request.headers.host}${request.url}`
      this.visited.push(path)
      this.headers.push(request.headers)
      const page = this.pages[path]
      if (page === undefined) answer(404)(request, response)
      else if (typeof page === 'string') html(page)(request, response)
      else page(request, response)
    })
    await new Promise<void>(resolve => this.server!.listen(0, '127.0.0.1', resolve))
    return this
  }

  async stop() {
    this.server?.closeAllConnections()
    await new Promise(resolve => this.server?.close(resolve))
  }

  readonly network: Network = {
    resolve: async hostname => {
      this.lookups.push(hostname)
      const planned = this.addresses[hostname] ?? [PUBLIC]
      if (!Array.isArray(planned[0])) return planned as string[]
      return (planned.length > 1 ? planned.shift() : planned[0]) as string[]
    },
    request: (options, onResponse) => {
      this.dialled.push(options)
      return httpRequest({ ...options, host: '127.0.0.1', port: (this.server!.address() as AddressInfo).port }, onResponse)
    },
  }
}
