import { WorkspaceForbiddenError } from './errors'

// For changes that decide where customers are sent: only JSON from DoughForge's own pages.
export function assertSameSiteJson(request: Request): void {
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json' || request.headers.get('sec-fetch-site') === 'cross-site') {
    throw new WorkspaceForbiddenError('Use DoughForge to do this.')
  }
}
