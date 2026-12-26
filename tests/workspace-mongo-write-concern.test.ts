import assert from 'node:assert/strict'
import test from 'node:test'
import { normalizeMongoUri } from '../lib/workspace/mongoUri'
import { ignoreSuccessfulWriteConcern, isSuccessfulWriteConcernQuirk } from '../lib/workspace/mongoWrite'

test('normalizeMongoUri rewrites the invalid write-concern mode major to majority', () => {
  const rewritten = normalizeMongoUri('mongodb://127.0.0.1:27017/doughforge?w=major&retryWrites=true')
  const parsed = new URL(rewritten)
  assert.equal(parsed.searchParams.get('w'), 'majority')
  assert.equal(parsed.searchParams.get('retryWrites'), 'true')
  assert.equal(normalizeMongoUri('mongodb://127.0.0.1:27017/doughforge?w=majority').includes('w=majority'), true)
  assert.equal(normalizeMongoUri('mongodb://127.0.0.1:27017/doughforge'), 'mongodb://127.0.0.1:27017/doughforge')
})

test('successful local write-concern quirks are treated as completed writes', async () => {
  const quirk = {
    code: 79,
    errorResponse: { ok: 1 },
  }
  assert.equal(isSuccessfulWriteConcernQuirk(quirk), true)
  assert.equal(isSuccessfulWriteConcernQuirk({ code: 79, errorResponse: { ok: 0 } }), false)
  assert.equal(isSuccessfulWriteConcernQuirk(new Error('network')), false)

  const recovered = await ignoreSuccessfulWriteConcern(
    Promise.reject(quirk),
    'completed'
  )
  assert.equal(recovered, 'completed')
  await assert.rejects(() => ignoreSuccessfulWriteConcern(Promise.reject(new Error('write failed')), 'completed'))
})
