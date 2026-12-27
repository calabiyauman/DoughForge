import assert from 'node:assert/strict'
import test from 'node:test'
import { setRole } from '../helpers/assistantFixture'
import { connectionFixture, DAY, KEY } from '../helpers/connectionFixture'
import { sandbox } from '../helpers/FakeSquare'
import {
  cancelConnection, closeBakeryConnections, confirmConnection, disconnect, finishConnection, renewConnection, renewDueConnections, startConnection,
  viewConnection, withAccess,
} from '@/lib/connections/service'
import type { ConnectionAudit } from '@/lib/connections/types'
import { tokenVault } from '@/lib/connections/vault'
import { WorkspaceError, WorkspaceForbiddenError, WorkspaceKillSwitchError, WorkspaceNotFoundError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { deleteBakeryTenant, exportBakeryBackup, getWorkspaceSnapshot, restoreBakeryFromBackup } from '@/lib/workspace/service'

const code = (value: string) => (error: unknown) => error instanceof WorkspaceError && error.code === value

test('an owner connects after confirming the account, and nothing readable is stored', async () => {
  const { open, square, records, mongo, connections } = await connectionFixture()
  const { start, finish, view, confirm, live, bakeryId } = await open()
  const state = await start()
  assert.doesNotMatch(JSON.stringify(mongo.collection('connectionStates').docs), new RegExp(state))
  assert.equal(await finish(state), 'confirm')
  const waiting = await view()
  assert.deepEqual([waiting.state, waiting.pending?.accountName, await live()], ['confirm', 'Corner Bakery LLC', null])
  await confirm()
  const connected = await view()
  assert.deepEqual([connected.state, connected.accountName, connected.pending], ['connected', 'Corner Bakery LLC', null])
  const [record] = records()
  assert.equal(records().length, 1)
  assert.deepEqual([record.bakeryId, record.accountId, record.environment, record.scopes, record.connectedBy], [bakeryId, 'M-ONE', 'sandbox', ['MERCHANT_PROFILE_READ', 'ORDERS_READ'], 'owner'])
  assert.equal(record.purgeAt ?? null, null)
  const everything = JSON.stringify(['bakeryConnections', 'connectionStates', 'connectionAccounts', 'connectionAudit'].map(name => mongo.collection(name).docs))
  assert.doesNotMatch(everything, /SECRET|CODE-/)
  assert.doesNotMatch(JSON.stringify([waiting, connected]), /SECRET|nonce|M-ONE/)
  assert.deepEqual((mongo.collection('connectionAudit').docs as unknown as ConnectionAudit[]).map(row => [row.action, row.outcome, row.userId]), [['connect', 'done', 'owner']])
  assert.equal(await withAccess(connections, (await live())!, 'owner', async token => square.access.get(token)), 'M-ONE')
})

test('a return works once, in time, and only for the same person, session, membership and address', async () => {
  const { open, connections, workspace, mongo, square } = await connectionFixture()
  const { start, finish, view, signedIn, membership } = await open()
  const other = await open('second')
  const used = await start()
  assert.equal(await finish(used), 'confirm')
  assert.equal(await finish(used), 'expired')
  assert.equal(await finish('made-up'), 'expired')
  assert.equal(await finish(await start(), 'M-ONE', other.signedIn), 'expired')
  assert.equal(await finish(await start(), 'M-ONE', { ...signedIn, sessionId: 'another-session' }), 'expired')
  assert.equal(await finish(await start(), 'M-ONE', { ...signedIn, actor: other.actor }), 'expired')
  const change = async (values: Record<string, unknown>) => {
    const state = await start()
    Object.assign(mongo.collection('connectionStates').docs.at(-1)!, values)
    return finish(state)
  }
  assert.equal(await change({ expiresAt: new Date(Date.now() - 1) }), 'expired')
  assert.equal(await change({ redirectUri: 'https://elsewhere.example.test/callback' }), 'expired')
  assert.equal(await change({ environment: 'production' }), 'expired')
  assert.equal(await change({ membershipId: 'older-membership' }), 'expired')
  const exchanges = square.requests.length
  const reply = async (error: string) => finishConnection(workspace, connections, signedIn, 'square', { state: await start(), code: '', error })
  assert.equal(await reply('access_denied'), 'cancelled')
  assert.equal(await reply('something_else'), 'failed')
  const state = await start()
  await setRole(workspace, membership, 'manager')
  await assert.rejects(finish(state), WorkspaceForbiddenError)
  assert.equal(square.requests.length, exchanges)
  assert.equal((await view()).state, 'not-connected')
})

test('roles, consent, the kill switch and missing setup are all enforced', async () => {
  const { open, connections, workspace } = await connectionFixture()
  const { actor, signedIn, bakeryId, membership, connect, view } = await open()
  const stranger = await open('stranger')
  const start = (who = signedIn, consent = true) => startConnection(workspace, connections, who, 'square', { bakeryId, consent })
  await assert.rejects(start(signedIn, false), WorkspaceValidationError)
  await assert.rejects(start(stranger.signedIn), WorkspaceForbiddenError)
  await connect()
  for (const role of ['manager', 'employee'] as const) {
    await setRole(workspace, membership, role)
    await assert.rejects(start(), WorkspaceForbiddenError)
    await assert.rejects(disconnect(workspace, connections, actor, 'square', { bakeryId }), WorkspaceForbiddenError)
    const seen = await view()
    assert.deepEqual([seen.state, seen.accountName, seen.environment, seen.hasRecord, seen.canSync], ['connected', null, 'sandbox', false, role === 'manager'])
    assert.doesNotMatch(JSON.stringify(seen), /Corner|M-ONE/)
  }
  await setRole(workspace, membership, 'owner')
  for (const [change, error, state] of [
    [{ paused: true }, WorkspaceKillSwitchError, 'paused'], [{ vault: null }, WorkspaceError, 'unavailable'], [{ providers: { square: null } }, WorkspaceError, 'unavailable'],
  ] as const) {
    const off = { ...connections, ...change }
    await assert.rejects(startConnection(workspace, off, signedIn, 'square', { bakeryId, consent: true }), error)
    assert.equal((await viewConnection(workspace, off, actor, 'square', bakeryId)).state, state)
  }
  // Disconnecting still works with the switch on.
  assert.deepEqual(await disconnect(workspace, { ...connections, paused: true }, actor, 'square', { bakeryId }), { revoked: true })
})

test('a sign-in with a missing permission or an unreadable account connects nothing and gives the access back', async () => {
  const { open, square, records } = await connectionFixture()
  const { start, finish, connect, live } = await open()
  const failed = async () => {
    assert.equal(await finish(await start()), 'failed')
    assert.deepEqual([square.access.size, records().length], [0, 0])
  }
  square.granted = ['MERCHANT_PROFILE_READ']
  await failed()
  square.granted = ['MERCHANT_PROFILE_READ', 'ORDERS_READ', 'ITEMS_READ']
  // The first reply is the new access, the second the account.
  square.next.push(null, Response.json({ merchant: { id: 'M-ONE' } }))
  await failed()
  square.next.push(null, Response.json({ merchant: { id: 'M-TWO', business_name: 'Not who signed in' } }))
  await failed()
  // What Square says it granted is what gets recorded. If it won't say, what we asked for is.
  await connect()
  assert.deepEqual((await live())!.scopes, square.granted)
  square.next.push(null, null, Response.json({}, { status: 404 }))
  await connect()
  assert.deepEqual((await live())!.scopes, ['MERCHANT_PROFILE_READ', 'ORDERS_READ'])
})

test('one Square account cannot serve two bakeries, and refusing the second leaves the first working', async () => {
  const { open, connections, square, records } = await connectionFixture()
  const first = await open('one')
  const second = await open('two')
  // Both reach the confirmation before either has finished.
  assert.equal(await second.finish(await second.start()), 'confirm')
  await first.connect()
  await assert.rejects(second.confirm(), code('account_in_use'))
  assert.equal(await second.finish(await second.start()), 'in-use')
  assert.deepEqual(records().map(row => row.bakeryId), [first.bakeryId])
  assert.ok(square.requests.filter(({ path }) => path === '/oauth2/revoke').every(({ body }) => body.revoke_only_access_token === true))
  assert.equal(await withAccess(connections, (await first.live())!, 'one', async token => square.access.get(token)), 'M-ONE')
  // Once the first bakery lets go, the second can connect.
  await disconnect(first.store, connections, first.actor, 'square', { bakeryId: first.bakeryId })
  await second.connect()
  assert.equal((await second.view()).state, 'connected')
})

test('choosing the wrong account: cancel keeps the working one, confirm switches and ends the old one', async () => {
  const { open, connections, workspace, square } = await connectionFixture()
  const { connect, start, finish, view, confirm, live, age, actor, bakeryId } = await open()
  await connect()
  age({ locations: [{ externalId: 'L1', locationId: 'x' }] })
  await finish(await start(), 'M-TWO')
  const { pending } = await view()
  assert.deepEqual(await cancelConnection(workspace, connections, actor, 'square', { bakeryId, connectionId: pending!.connectionId }), { revoked: true })
  assert.deepEqual([(await view()).state, [...square.refresh.values()]], ['connected', ['M-ONE']])
  // Reconnecting the same account keeps the chosen locations and must not end its own access.
  await connect()
  assert.deepEqual((await live())!.locations, [{ externalId: 'L1', locationId: 'x' }])
  assert.ok([...square.access.values()].includes('M-ONE'))
  await finish(await start(), 'M-TWO')
  assert.deepEqual(await confirm(), { previousRevoked: true })
  assert.deepEqual([(await live())!.accountId, (await live())!.locations, new Set(square.access.values())], ['M-TWO', [], new Set(['M-TWO'])])
})

test('a confirmation works once, for the person who connected, for 30 minutes', async () => {
  const { open, connections, workspace, records } = await connectionFixture()
  const { start, finish, view, actor, bakeryId } = await open()
  await finish(await start())
  const { connectionId } = (await view()).pending!
  const confirm = () => confirmConnection(workspace, connections, actor, 'square', { bakeryId, connectionId })
  const [pending] = records()
  pending.connectedBy = 'co-owner'
  assert.equal((await view()).pending, null)
  await assert.rejects(confirm(), code('connection_expired'))
  pending.connectedBy = actor.userId
  pending.createdAt = new Date(Date.now() - 31 * 60_000)
  await assert.rejects(confirm(), code('connection_expired'))
  pending.createdAt = new Date()
  const results = await Promise.allSettled([confirm(), confirm()])
  assert.deepEqual(results.map(({ status }) => status).sort(), ['fulfilled', 'rejected'])
  assert.deepEqual(records().map(({ status }) => status), ['active'])
})

test('old access is renewed once, even when several people need it together', async () => {
  const { open, connections, square } = await connectionFixture()
  const { connect, live, age } = await open()
  await connect()
  const refreshes = () => square.requests.filter(({ body }) => body.grant_type === 'refresh_token').length
  const use = async () => withAccess(connections, (await live())!, 'owner', async token => token)
  await use()
  assert.equal(refreshes(), 0)
  age({ refreshedAt: new Date(Date.now() - 6 * DAY) })
  const tokens = await Promise.all([use(), use(), use()])
  assert.equal(refreshes(), 1)
  assert.ok(tokens.every(token => square.access.has(token)))
  assert.ok(Date.now() - (await live())!.refreshedAt.getTime() < 60_000)
})

test('a refused renewal asks the owner to reconnect; an outage does not', async () => {
  const { open, connections, square, mongo } = await connectionFixture()
  const { connect, live, age, view, actor } = await open()
  await connect()
  const use = async () => withAccess(connections, (await live())!, actor.userId, async token => token)
  age({ refreshedAt: new Date(Date.now() - 8 * DAY) })
  square.status = 503
  assert.match(await use(), /^SECRET-access/)
  age({ expiresAt: new Date(Date.now() - 1) })
  await assert.rejects(use(), code('connection_unanswered'))
  assert.equal((await view()).state, 'connected')
  square.status = 200
  square.revokeAll('M-ONE')
  await assert.rejects(use(), (error: Error) => code('connection_needs_reconnecting')(error) && !/SECRET|provider detail/.test(JSON.stringify([error, error.message, error.stack, (error as { cause?: unknown }).cause])))
  assert.equal((await view()).state, 'needs-reconnecting')
  assert.doesNotMatch(JSON.stringify(mongo.collection('connectionAudit').docs), /SECRET|provider detail/)
  await connect()
  assert.equal((await view()).state, 'connected')
})

test('access refused during use, another key or another environment never reaches Square again', async () => {
  const { open, connections, square } = await connectionFixture()
  const { connect, live, age, view } = await open()
  await connect()
  const record = (await live())!
  const use = (change = {}) => withAccess({ ...connections, ...change }, record, 'owner', token => square.service.locations(token))
  await assert.rejects(use({ vault: tokenVault({ CONNECTIONS_ENCRYPTION_KEY: `v2:${KEY.slice(3)}` }) }), code('connection_needs_reconnecting'))
  age({ status: 'active' })
  square.access.clear()
  await assert.rejects(use(), code('connection_needs_reconnecting'))
  age({ status: 'active', environment: 'production', refreshedAt: new Date(0) })
  const before = square.requests.length
  assert.equal(await renewConnection(connections, (await live())!), 'unavailable')
  assert.deepEqual([(await view()).state, square.requests.length], ['needs-reconnecting', before])
})

test('disconnecting deletes the keys even if Square cannot confirm, and says so', async () => {
  const { open, connections, workspace, square, records, mongo } = await connectionFixture()
  const { connect, actor, bakeryId, view } = await open()
  const end = () => disconnect(workspace, connections, actor, 'square', { bakeryId })
  await connect()
  assert.deepEqual([await end(), square.access.size, square.refresh.size, records().length], [{ revoked: true }, 0, 0, 0])
  const last = square.requests.at(-1)!
  assert.deepEqual([last.path, last.headers.Authorization, last.body], ['/oauth2/revoke', `Client ${sandbox.secret}`, { client_id: sandbox.applicationId, merchant_id: 'M-ONE', revoke_only_access_token: false }])
  await assert.rejects(end(), WorkspaceNotFoundError)
  await connect()
  square.status = 500
  assert.deepEqual([await end(), records().length, (await view()).state], [{ revoked: false }, 0, 'not-connected'])
  assert.equal(mongo.collection('connectionAccounts').docs.length, 0)
  const audits = mongo.collection('connectionAudit').docs as unknown as ConnectionAudit[]
  assert.deepEqual(audits.filter(row => row.action === 'disconnect').map(row => [row.outcome, row.detail.revoked]), [['done', true], ['done', false]])
})

test('a renewal in progress cannot bring back a disconnected account', async () => {
  const { open, connections, workspace, square, records } = await connectionFixture()
  const { connect, live, actor, bakeryId } = await open()
  await connect()
  const during = async (work: () => Promise<unknown>) => {
    let release = () => {}
    let started = () => {}
    const running = new Promise<void>(resolve => { started = resolve })
    square.onRefresh = () => { started(); return new Promise(resolve => { release = resolve }) }
    const renewal = renewConnection(connections, (await live())!)
    await running
    await work()
    release()
    return renewal
  }
  // Disconnecting has begun but Square has not ended access yet, so the renewal itself succeeds.
  const begun = async () => connections.store.update((await live())!, { status: 'disconnecting', lockId: '', lockedUntil: new Date(0) })
  assert.equal(await during(begun), 'busy')
  assert.equal((await live())!.status, 'disconnecting')
  assert.equal(await during(() => disconnect(workspace, connections, actor, 'square', { bakeryId })), 'rejected')
  assert.deepEqual([records().length, square.access.size], [0, 0])
})

test('the daily job renews before seven days, recovers, tidies up and reports only counts', async () => {
  const { open, connections, square, records } = await connectionFixture()
  const [due, fresh, refused] = [await open('due'), await open('fresh'), await open('refused')]
  square.merchants['M-THREE'] = square.merchants['M-TWO']
  await due.connect('M-ONE')
  await fresh.connect('M-TWO')
  await refused.connect('M-THREE')
  due.age({ refreshedAt: new Date(Date.now() - 6 * DAY - 1000) })
  refused.age({ refreshedAt: new Date(Date.now() - 7 * DAY) })
  const kept = [...square.refresh].filter(([, owner]) => owner === 'M-THREE')
  kept.forEach(([token]) => square.refresh.delete(token))
  await fresh.finish(await fresh.start(), 'M-TWO')
  records().find(row => row.status === 'pending')!.createdAt = new Date(Date.now() - DAY)
  const result = await renewDueConnections(connections)
  assert.deepEqual(result, { available: true, renewed: 1, needsReconnecting: 1, failed: 0, remaining: 0, abandonedRemoved: 1 })
  assert.deepEqual([(await fresh.view()).state, (await refused.view()).state], ['connected', 'needs-reconnecting'])
  assert.ok([...square.access.values()].includes('M-TWO'))
  kept.forEach(([token, owner]) => square.refresh.set(token, owner))
  assert.equal((await renewDueConnections(connections)).renewed, 1)
  assert.equal((await refused.view()).state, 'connected')
  assert.equal((await renewDueConnections({ ...connections, paused: true })).available, false)
})

test('deleting or restoring a bakery ends access first and removes every trace', async () => {
  const { open, connections, workspace, square, mongo } = await connectionFixture()
  const { connect, actor, bakery, bakeryId, view, start, finish } = await open()
  const other = await open('other')
  await other.connect('M-TWO')
  const end = (id: string, userId: string) => closeBakeryConnections(connections, id, userId)
  await connect()
  const backup = await exportBakeryBackup(workspace, actor, bakeryId)
  assert.doesNotMatch(JSON.stringify([backup, await getWorkspaceSnapshot(workspace, actor, bakeryId)]), /SECRET|M-ONE|Corner Bakery|nonce/)
  const confirm = bakery.storefront.slug
  const restored = await restoreBakeryFromBackup(workspace, actor, { confirm, dryRun: false, export: backup }, bakeryId, end)
  assert.deepEqual([restored.accessNotEnded, (await view()).state, [...square.access.values()]], [[], 'not-connected', ['M-TWO']])
  await connect()
  await finish(await start())
  square.status = 500
  await assert.rejects(deleteBakeryTenant(workspace, actor, { confirm: 'wrong' }, bakeryId, end), WorkspaceValidationError)
  assert.equal((await connections.store.list(bakeryId)).length, 2)
  assert.deepEqual((await deleteBakeryTenant(workspace, actor, { confirm }, bakeryId, end)).accessNotEnded, ['Square'])
  for (const name of ['bakeryConnections', 'connectionStates', 'connectionAccounts', 'connectionAudit']) {
    assert.ok(mongo.collection(name).docs.every(row => row.bakeryId === other.bakeryId), name)
  }
  assert.equal((await other.view()).state, 'connected')
})
