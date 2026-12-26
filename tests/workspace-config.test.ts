import assert from 'node:assert/strict'
import test from 'node:test'
import { getWorkspaceConfig, isWorkspaceConfigured, missingWorkspaceConfig } from '../lib/workspace/config'
import { WorkspaceConfigError } from '../lib/workspace/errors'

test('workspace config fails closed when required environment names are missing', () => {
  const env = { MONGODB_URI: '', MONGODB_DB: 'doughforge' }
  assert.deepEqual(missingWorkspaceConfig(env), ['MONGODB_URI', 'BETTER_AUTH_SECRET'])
  assert.equal(isWorkspaceConfigured(env), false)
  assert.throws(() => getWorkspaceConfig(env), WorkspaceConfigError)
})

test('workspace config rejects a short auth secret', () => {
  const env = {
    MONGODB_URI: 'mongodb://127.0.0.1:27017',
    MONGODB_DB: 'doughforge',
    BETTER_AUTH_SECRET: 'too-short',
  }
  assert.equal(isWorkspaceConfigured(env), false)
  assert.throws(() => getWorkspaceConfig(env), /at least 32 characters/)
})
