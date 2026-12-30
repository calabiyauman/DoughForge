import assert from 'node:assert/strict'
import test from 'node:test'
import { googlePlaces } from '@/lib/google-places/client'
import { WorkspaceError } from '@/lib/workspace/errors'

const SESSION = '3519edfe-0f75-4a30-bfe4-7cbd89340b2c'
const PLACE = 'ChIJBakeryPlace0001'

function clientFor(response: Response | null) {
  return googlePlaces('test-key', (async () => {
    if (!response) throw new Error('offline')
    return response
  }) as typeof fetch)
}

async function failure(run: Promise<unknown>) {
  try {
    await run
    assert.fail('expected Google Places to fail')
  } catch (error) {
    assert.ok(error instanceof WorkspaceError)
    return error
  }
}

test('Google key and permission failures are not reported as a Maps outage', async () => {
  const denied = await failure(clientFor(Response.json({
    error: { status: 'PERMISSION_DENIED', details: [{ reason: 'ACCESS_DENIED' }] },
  }, { status: 403 })).search('Harbor'))
  assert.equal(denied.status, 503)
  assert.equal(denied.code, 'places_denied')

  const invalid = await failure(clientFor(Response.json({
    error: { status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] },
  }, { status: 400 })).suggest('12 Main', SESSION))
  assert.equal(invalid.status, 503)
  assert.equal(invalid.code, 'places_denied')

  const details = await failure(clientFor(Response.json({
    error: { status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] },
  }, { status: 400 })).listing(PLACE))
  assert.equal(details.status, 503)
  assert.equal(details.code, 'places_denied')
})

test('a missing place stays a 404, and Google outages stay a 502', async () => {
  const missing = await failure(clientFor(Response.json({ error: {} }, { status: 404 })).listing(PLACE))
  assert.equal(missing.status, 404)
  assert.equal(missing.code, 'places_missing')

  const badId = await failure(clientFor(Response.json({ error: {} }, { status: 400 })).address(PLACE, SESSION))
  assert.equal(badId.status, 404)
  assert.equal(badId.code, 'places_missing')

  const quota = await failure(clientFor(Response.json({ error: { status: 'RESOURCE_EXHAUSTED' } }, { status: 429 })).search('Harbor'))
  assert.equal(quota.status, 429)
  assert.equal(quota.code, 'places_limit')

  const outage = await failure(clientFor(Response.json({ error: { status: 'UNAVAILABLE' } }, { status: 503 })).search('Harbor'))
  assert.equal(outage.status, 502)
  assert.equal(outage.code, 'places_failed')

  const offline = await failure(clientFor(null).search('Harbor'))
  assert.equal(offline.status, 502)
  assert.equal(offline.code, 'places_failed')
})
