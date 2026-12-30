import assert from 'node:assert/strict'
import { createHmac, randomUUID } from 'node:crypto'
import test from 'node:test'
import { now, product, setRole } from '../helpers/assistantFixture'
import { connectionFixture, DAY } from '../helpers/connectionFixture'
import { FakeMeta, FB } from '../helpers/FakeMeta'
import { MemoryAssistantState } from '@/lib/assistant/memoryState'
import type { Model } from '@/lib/assistant/responses'
import { FACEBOOK_SCOPES, facebookOAuth, MESSAGING_SCOPES, PAGE_WEBHOOK_FIELDS, pictureOf } from '@/lib/connections/meta'
import { confirmConnection, disconnect, finishConnection, removeMetaAccount, startConnection, viewConnection } from '@/lib/connections/service'
import { draftReply } from '@/lib/social/draft'
import { preparedDrafts } from '@/lib/social/drafts'
import { createOrder, listConversations, listInbox, openConversation, sendReply, setManual } from '@/lib/social/inbox'
import { liveInbox } from '@/lib/social/live'
import { connectedPage } from '@/lib/social/page'
import { deletePost, editPost, openSocial, publishPost, readEngagement } from '@/lib/social/posts'
import { paymentLinkOf, replyProblem } from '@/lib/social/rules'
import { ensureSocialIndexes, SOCIAL_COLLECTIONS, socialStore } from '@/lib/social/store'
import { importInboxHistory } from '@/lib/social/history'
import { receiveMetaEvents, sameSecret, signedByMeta } from '@/lib/social/webhook'
import { WorkspaceForbiddenError } from '@/lib/workspace/errors'
import { TENANT_COLLECTIONS } from '@/lib/workspace/tenantCollections'

async function setUp() {
  const fixture = await connectionFixture()
  const meta = new FakeMeta()
  meta.permissions = [...FACEBOOK_SCOPES, ...MESSAGING_SCOPES]
  meta.pages.push({ id: '901', name: 'Second Shop', access_token: 'other-token', tasks: ['MANAGE'] }, { id: '902', name: 'Analyst Only', access_token: 'x', tasks: ['ANALYZE'] })
  const { workspace, connections, mongo } = fixture
  connections.providers.facebook = facebookOAuth(FB, meta.send)
  connections.social = socialStore(mongo.db)
  await ensureSocialIndexes(mongo.db)
  const bakery = await fixture.open()
  const { bakeryId, actor, signedIn } = bakery
  const signIn = async (who = signedIn, id = bakeryId) => {
    const state = new URL(await startConnection(workspace, connections, who, 'facebook', { bakeryId: id, consent: true })).searchParams.get('state')!
    assert.equal(await finishConnection(workspace, connections, who, 'facebook', { state, code: 'code', error: '' }), 'confirm')
    return (await viewConnection(workspace, connections, who.actor, 'facebook', id)).pending!
  }
  const connect = async () => confirmConnection(workspace, connections, actor, 'facebook', { bakeryId, connectionId: (await signIn()).connectionId, pageId: '900' })
  const social = () => openSocial(workspace, connections, actor, bakeryId)
  const calls = (path: string, method = 'POST') => meta.calls.filter(call => call.path === `graph.facebook.com/${path}` && call.method === method)
  return { ...fixture, meta, bakery, bakeryId, actor, signIn, connect, social, calls }
}

const post = (changes: Record<string, unknown> = {}) => ({ approved: true, key: randomUUID(), pageId: '900', message: 'Pumpkin bread is back!\n  Order today.', ...changes })

function event(object: 'page' | 'instagram', account: string, customer: string, message: Record<string, unknown>, at = Date.now(), echo = false) {
  const [sender, recipient] = echo ? [account, customer] : [customer, account]
  return JSON.stringify({ object, entry: [{ id: account, time: at, messaging: [{ sender: { id: sender }, recipient: { id: recipient }, timestamp: at, message: { ...message, ...(echo && { is_echo: true }) } }] }] })
}

test('only a Page the owner manages can be picked, and nothing connects before that', async () => {
  const { signIn, workspace, connections, actor, bakeryId, records, meta } = await setUp()
  const pending = await signIn()
  assert.deepEqual(pending.pages?.map(page => page.name), ['Flour House', 'Second Shop'])
  assert.doesNotMatch(JSON.stringify(pending), /token/)
  assert.equal(await connectedPage(connections, bakeryId), null)
  const confirm = (pageId?: string) => confirmConnection(workspace, connections, actor, 'facebook', { bakeryId, connectionId: pending.connectionId, pageId })
  await assert.rejects(confirm(), /Choose one of the Facebook Pages/)
  await assert.rejects(confirm('902'), /Choose one of the Facebook Pages/)
  meta.pages = meta.pages.filter(page => page.id !== '901')
  await assert.rejects(confirm('901'), /no longer lists this Page/)
  await confirm('900')
  const [record] = records()
  assert.equal(record.pages, undefined)
  assert.equal(record.page?.id, '900')
  assert.equal(record.page?.instagramId, '7')
  assert.equal(record.page?.messaging, true)
  const [subscribe] = meta.calls.filter(call => call.path === 'graph.facebook.com/900/subscribed_apps' && call.method === 'POST')
  assert.equal(subscribe.params.get('subscribed_fields'), PAGE_WEBHOOK_FIELDS)
  assert.equal(subscribe.params.get('access_token'), 'page-token')
  assert.equal(meta.subscribed.get('900'), PAGE_WEBHOOK_FIELDS)
  const view = await viewConnection(workspace, connections, actor, 'facebook', bakeryId)
  assert.doesNotMatch(JSON.stringify(view), /tokens|page-token/)
  assert.equal(pictureOf({ data: { url: 'https://evil.example/a.png' } }), '')
  assert.equal(pictureOf({ data: { url: 'https://scontent.xx.fbcdn.net/a.png' } }), 'https://scontent.xx.fbcdn.net/a.png')
})

test('a Page can belong to only one bakery', async () => {
  const { connect, open, signIn, meta, workspace, connections } = await setUp()
  await connect()
  const other = await open('second')
  meta.user = '501'
  const pending = await signIn(other.signedIn, other.bakeryId)
  await assert.rejects(confirmConnection(workspace, connections, other.actor, 'facebook', { bakeryId: other.bakeryId, connectionId: pending.connectionId, pageId: '900' }), { code: 'account_in_use' })
})

test('webhook messages stay in the bakery that owns the Page', async () => {
  const { connect, open, signIn, meta, workspace, connections, bakeryId, social } = await setUp()
  await connect()
  const other = await open('second')
  meta.user = '501'
  const pending = await signIn(other.signedIn, other.bakeryId)
  await confirmConnection(workspace, connections, other.actor, 'facebook', { bakeryId: other.bakeryId, connectionId: pending.connectionId, pageId: '901' })
  assert.equal(await receiveMetaEvents(connections, event('page', '900', '600', { mid: 'm-a', text: 'For Flour House' })), 1)
  assert.equal(await receiveMetaEvents(connections, event('page', '901', '600', { mid: 'm-b', text: 'For Second Shop' })), 1)
  assert.equal(await receiveMetaEvents(connections, event('instagram', '7', '700', { mid: 'm-ig', text: 'Instagram for Flour House' })), 1)
  const first = await listConversations(await social())
  const second = await listConversations(await openSocial(workspace, connections, other.actor, other.bakeryId))
  assert.deepEqual(first.map(chat => chat.lastText).sort(), ['For Flour House', 'Instagram for Flour House'])
  assert.deepEqual(second.map(chat => chat.lastText), ['For Second Shop'])
  assert.equal((await connections.store.forPage('900'))?.bakeryId, bakeryId)
  assert.equal((await connections.store.forPage('901'))?.bakeryId, other.bakeryId)
})

test('a post goes out only when approved, exactly as written, and only once', async () => {
  const { connect, social, calls } = await setUp()
  await connect()
  const owner = await social()
  await assert.rejects(publishPost(owner, post({ approved: false })), /Approve the exact content/)
  await assert.rejects(publishPost(owner, post({ pageId: '901' })), { code: 'page_changed' })
  assert.equal(calls('900/feed').length, 0)
  const input = post()
  const sent = await publishPost(owner, input)
  assert.equal(sent.url, 'https://www.facebook.com/900_1')
  assert.deepEqual(await publishPost(owner, input), sent)
  const [feed] = calls('900/feed')
  assert.equal(calls('900/feed').length, 1)
  assert.equal(feed.params.get('message'), input.message)
  assert.equal(feed.params.get('access_token'), 'page-token')
  assert.equal(feed.params.has('published'), false)
})

test('photos and scheduled posts use the Page’s own feed', async () => {
  const { connect, social, calls, workspace, bakeryId } = await setUp()
  await connect()
  const owner = await social()
  const photo = await workspace.createPhoto(bakeryId, { contentType: 'image/jpeg', bytes: new Uint8Array([0xff, 0xd8, 0xff]) }, now)
  const at = new Date(Date.now() + DAY)
  const sent = await publishPost(owner, post({ photoId: photo.id, scheduleAt: at.toISOString() }))
  assert.equal(sent.scheduledFor, at.toISOString())
  const [upload] = calls('900/photos')
  assert.equal(upload.file?.size, 3)
  assert.equal(upload.params.get('temporary'), 'true')
  const [feed] = calls('900/feed')
  assert.equal(feed.params.get('attached_media[0]'), '{"media_fbid":"4242"}')
  assert.equal(feed.params.get('published'), 'false')
  assert.equal(feed.params.get('scheduled_publish_time'), String(Math.floor(at.getTime() / 1000)))
  await assert.rejects(publishPost(owner, post({ scheduleAt: new Date(Date.now() + 60_000).toISOString() })), /between 10 minutes and 30 days/)
  const foreign = await workspace.createPhoto('someone-else', { contentType: 'image/jpeg', bytes: new Uint8Array([1]) }, now)
  await assert.rejects(publishPost(owner, post({ photoId: foreign.id })), /from your library/)
})

test('engagement, edits and deletes cover only posts DoughForge published', async () => {
  const { connect, social, calls, meta, records } = await setUp()
  await connect()
  const owner = await social()
  const sent = await publishPost(owner, post())
  const engagement = await readEngagement(owner)
  assert.equal(engagement.followers, 340)
  assert.deepEqual(engagement.posts[0].stats, { reactions: 12, comments: 3, shares: 2, published: true })
  meta.noComments = true
  assert.equal((await readEngagement(owner)).posts[0].stats?.comments, null)
  await editPost(owner, { approved: true, pageId: '900', id: sent.id, message: 'Updated' })
  assert.equal(calls('900_1')[0].params.get('message'), 'Updated')
  await assert.rejects(deletePost(owner, { approved: true, pageId: '900', id: 'nope' }), /isn’t in DoughForge/)
  await deletePost(owner, { approved: true, pageId: '900', id: sent.id })
  assert.equal(calls('900_1', 'DELETE').length, 1)
  meta.fail = { status: 403, code: 200 }
  await assert.rejects(publishPost(owner, post()), { code: 'facebook_refused' })
  assert.equal(records()[0].status, 'active')
})

test('only the owner can post or reply', async () => {
  const { connect, social, workspace, bakery } = await setUp()
  await connect()
  await setRole(workspace, bakery.membership, 'manager')
  await assert.rejects(social(), WorkspaceForbiddenError)
})

test('webhooks must be signed and land only on the connected Page', async () => {
  const body = Buffer.from('{"object":"page"}')
  const signature = `sha256=${createHmac('sha256', 'fb-secret').update(body).digest('hex')}`
  assert.equal(signedByMeta(body, signature, 'fb-secret'), true)
  assert.equal(signedByMeta(body, signature, 'other'), false)
  assert.equal(signedByMeta(body, '', 'fb-secret'), false)
  assert.equal(sameSecret('', ''), false)
  assert.equal(sameSecret('abc', 'abc'), true)

  const { connect, connections, social } = await setUp()
  await connect()
  const hello = event('page', '900', '600', { mid: 'm1', text: 'Do you have buns Saturday?' })
  assert.equal(await receiveMetaEvents(connections, hello), 1)
  assert.equal(await receiveMetaEvents(connections, hello), 0)
  assert.equal(await receiveMetaEvents(connections, event('page', '901', '600', { mid: 'm2', text: 'Other page' })), 0)
  assert.equal(await receiveMetaEvents(connections, event('instagram', '7', '700', { mid: 'm3', attachments: [{ type: 'image', payload: { url: 'https://x' } }] })), 1)
  const owner = await social()
  const chats = await listConversations(owner)
  assert.deepEqual(chats.map(chat => chat.channel).sort(), ['instagram', 'messenger'])
  const messenger = chats.find(chat => chat.channel === 'messenger')!
  const opened = await openConversation(owner, messenger.id)
  assert.equal(opened.conversation.name, 'Sam Lee')
  assert.equal(opened.conversation.unread, false)
  assert.equal(opened.messages.length, 1)
  await receiveMetaEvents(connections, event('instagram', '7', '700', { mid: 'm3', is_deleted: true }))
  assert.equal((await listConversations(owner)).length, 1)
})

test('replies need approval and stay inside the 24-hour window', async () => {
  const { connect, connections, social, calls, mongo } = await setUp()
  await connect()
  await receiveMetaEvents(connections, event('page', '900', '600', { mid: 'm1', text: 'Hi' }))
  const owner = await social()
  const [{ id }] = await listConversations(owner)
  const reply = (changes: Record<string, unknown> = {}) => ({ id, approved: true, key: randomUUID(), text: 'Yes, we do!', ...changes })
  await assert.rejects(sendReply(owner, reply({ approved: false })), /Approve the exact content/)
  await assert.rejects(sendReply(owner, reply({ paymentLink: 'https://pay.example/1' })), /Add the payment link/)
  const input = reply({ text: 'Deposit: https://pay.example/1', paymentLink: 'https://pay.example/1' })
  await sendReply(owner, input)
  await assert.rejects(sendReply(owner, input), { code: 'reply_sent' })
  const [sent] = calls('900/messages')
  assert.equal(sent.params.get('messaging_type'), 'RESPONSE')
  assert.equal(sent.params.get('recipient'), '{"id":"600"}')
  assert.equal(sent.params.get('message'), JSON.stringify({ text: input.text }))
  await receiveMetaEvents(connections, event('page', '900', '600', { mid: 'm_out_1', text: input.text }, Date.now(), true))
  const opened = await openConversation(owner, id)
  assert.equal(opened.messages.length, 2)
  assert.equal(opened.conversation.paymentLink, 'https://pay.example/1')
  mongo.collection('inboxConversations').docs[0].customerAt = new Date(Date.now() - DAY - 1000)
  await assert.rejects(sendReply(owner, reply()), { code: 'reply_window_closed' })
  assert.equal(calls('900/messages').length, 1)
  assert.ok(replyProblem('instagram', 'é'.repeat(600)))
  assert.equal(paymentLinkOf('http://pay.example'), null)
})

test('suggested replies use the menu, never send, and stop after a takeover', async () => {
  const { connect, connections, social, calls, workspace, bakeryId } = await setUp()
  await connect()
  await workspace.createCatalogItem(bakeryId, product(), now)
  await receiveMetaEvents(connections, event('page', '900', '600', { mid: 'm1', text: 'How much is a bun?' }))
  const owner = await social()
  const [{ id }] = await listConversations(owner)
  const state = new MemoryAssistantState()
  let seen = ''
  const model = (): Model => async body => {
    seen = String(body.input)
    return { status: 'completed', output_text: 'Buns are $3.00.', output: [], usage: undefined }
  }
  assert.equal(await draftReply(owner, id, state, model), 'Buns are $3.00.')
  assert.match(seen, /\$3\.00/)
  assert.match(seen, /remainingThisWeek/)
  assert.equal(calls('900/messages').length, 0)
  await setManual(owner, { id, manual: true })
  await assert.rejects(draftReply(owner, id, state, model), { code: 'manual_mode' })
})

test('a conversation becomes one tracked order', async () => {
  const { connect, connections, social, workspace, bakeryId, bakery } = await setUp()
  await connect()
  const bun = await workspace.createCatalogItem(bakeryId, product(), now)
  await receiveMetaEvents(connections, event('instagram', '7', '700', { mid: 'm1', text: 'Two buns please' }))
  const owner = await social()
  const [{ id }] = await listConversations(owner)
  const input = {
    id, customerName: 'Ana Ruiz', email: '', preferredDate: new Date(Date.now() + 2 * DAY).toISOString().slice(0, 10),
    locationId: bakery.locations[0].id, items: [{ catalogItemId: bun.id, quantity: 2 }],
  }
  await assert.rejects(createOrder(owner, { ...input, items: [] }), /Add at least one product/)
  const order = await createOrder(owner, input)
  assert.equal(order.estimatedSubtotalCents, 600)
  assert.equal(order.email, '')
  assert.match(order.notes, /From Instagram/)
  await assert.rejects(createOrder(owner, input), { code: 'order_exists' })
  assert.equal((await workspace.listRequests(bakeryId)).length, 1)
})

test('disconnecting stops webhooks and deletes posts and messages', async () => {
  for (const name of SOCIAL_COLLECTIONS) assert.ok((TENANT_COLLECTIONS as readonly string[]).includes(name), name)
  const { connect, connections, social, calls, mongo, workspace, actor, bakeryId, meta } = await setUp()
  const fill = async () => {
    await connect()
    await publishPost(await social(), post())
    await receiveMetaEvents(connections, event('page', '900', '600', { mid: 'm1', text: 'Hi' }))
  }
  const left = () => SOCIAL_COLLECTIONS.reduce((sum, name) => sum + mongo.collection(name).docs.length, 0)
  await fill()
  assert.equal((await connections.social!.export(bakeryId)).conversations[0].messages.length, 1)
  await disconnect(workspace, connections, actor, 'facebook', { bakeryId })
  assert.equal(calls('900/subscribed_apps', 'DELETE').length, 1)
  assert.equal(meta.subscribed.has('900'), false)
  assert.equal(left(), 0)
  assert.equal(mongo.collection('connectionAccounts').docs.length, 0)
  assert.equal(await receiveMetaEvents(connections, event('page', '900', '600', { mid: 'm2', text: 'Again' })), 0)
  await fill()
  await removeMetaAccount(connections, 'facebook', '500')
  assert.equal(calls('900/subscribed_apps', 'DELETE').length, 2)
  assert.equal(meta.subscribed.has('900'), false)
  assert.equal(left(), 0)
  assert.equal(mongo.collection('connectionAccounts').docs.length, 0)
})

test('without messaging permissions the Page still posts', async () => {
  const { meta, connect, connections, bakeryId, calls } = await setUp()
  meta.permissions = [...FACEBOOK_SCOPES]
  await connect()
  const page = await connectedPage(connections, bakeryId)
  assert.equal(page?.messaging, false)
  assert.equal(page?.instagramId, '')
  assert.equal(calls('900/subscribed_apps').length, 0)
})

test('a failed Page subscription keeps posting and leaves the inbox off', async () => {
  const { meta, workspace, connections, actor, bakeryId, signIn, records } = await setUp()
  meta.subscribeFail = true
  const pending = await signIn()
  const confirmed = await confirmConnection(workspace, connections, actor, 'facebook', { bakeryId, connectionId: pending.connectionId, pageId: '900' })
  assert.equal(confirmed.inboxFailed, true)
  const page = await connectedPage(connections, bakeryId)
  assert.equal(page?.messaging, false)
  assert.equal(records()[0].status, 'active')
  assert.equal(await receiveMetaEvents(connections, event('page', '900', '600', { mid: 'm1', text: 'Hi' })), 0)
  assert.equal(meta.subscribed.has('900'), false)
})

test('connecting a Page imports earlier Messenger and Instagram conversations', async () => {
  const { connect, connections, bakeryId, actor, social, meta, workspace, open, mongo } = await setUp()
  const earlier = new Date(Date.now() - 3 * DAY).toISOString()
  meta.history.MESSENGER = [{
    participants: { data: [{ id: '900', name: 'Flour House' }, { id: '600', name: 'Sam Lee' }] },
    messages: { data: [
      { id: 'm_old_2', message: 'See you Saturday', from: { id: '900' }, created_time: earlier },
      { id: 'm_old_1', message: 'Can I order a loaf?', from: { id: '600' }, created_time: new Date(Date.now() - 4 * DAY).toISOString() },
    ] },
  }]
  meta.history.INSTAGRAM = [{
    participants: { data: [{ id: '7', username: 'flourhouse' }, { id: '700', name: 'Ana Ruiz' }] },
    messages: { data: [{ id: 'm_ig_old', message: 'Two buns please', from: { id: '700' }, created_time: earlier }] },
  }]
  await connect()
  await importInboxHistory(connections, bakeryId, actor.userId)
  const owner = await social()
  const chats = await listConversations(owner)
  assert.deepEqual(chats.map(chat => [chat.channel, chat.name, chat.lastText, chat.unread]).sort(), [
    ['instagram', 'Ana Ruiz', 'Two buns please', false],
    ['messenger', 'Sam Lee', 'See you Saturday', false],
  ])
  const messenger = chats.find(chat => chat.channel === 'messenger')!
  const opened = await openConversation(owner, messenger.id)
  assert.deepEqual(opened.messages.map(line => line.text), ['Can I order a loaf?', 'See you Saturday'])
  assert.ok(Date.parse(opened.conversation.replyUntil) < Date.now())
  const bun = await workspace.createCatalogItem(bakeryId, product(), now)
  const order = await createOrder(owner, {
    id: messenger.id, customerName: 'Sam Lee', email: '', preferredDate: new Date(Date.now() + 2 * DAY).toISOString().slice(0, 10),
    locationId: (await workspace.listLocations(bakeryId))[0].id, items: [{ catalogItemId: bun.id, quantity: 1 }],
  })
  assert.equal(order.customerName, 'Sam Lee')
  assert.equal((await openConversation(owner, messenger.id)).conversation.requestId, order.id)
  const other = await open('second')
  assert.equal((await connections.social!.conversations(other.bakeryId)).length, 0)
  await importInboxHistory(connections, bakeryId, actor.userId)
  assert.equal(meta.calls.filter(call => call.path === 'graph.facebook.com/900/conversations').length, 2)
  await disconnect(workspace, connections, actor, 'facebook', { bakeryId })
  assert.equal(mongo.collection('inboxConversations').docs.length, 0)
  assert.equal(mongo.collection('inboxMessages').docs.length, 0)
})

function messengerThread(index: number, messages: Record<string, unknown>[]) {
  const customer = String(600 + index)
  return {
    id: `t_m${index}`,
    participants: { data: [{ id: '900', name: 'Flour House' }, { id: customer, name: `Customer ${index}` }] },
    messages,
  }
}

test('inbox loads later conversations and older messages with Graph cursors', async () => {
  const { connect, connections, bakeryId, actor, social, meta, records } = await setUp()
  const at = (days: number) => new Date(Date.now() - days * DAY).toISOString()
  meta.history.MESSENGER = Array.from({ length: 26 }, (_, index) => messengerThread(index, [
    { id: `m_page_${index}`, message: `Hello ${index}`, from: { id: String(600 + index) }, created_time: at(index + 1) },
  ]))
  meta.history.MESSENGER[0] = messengerThread(0, Array.from({ length: 26 }, (_, index) => ({
    id: `m_old_${25 - index}`, message: `Line ${25 - index}`, from: { id: '600' }, created_time: at(index + 1),
  })))
  await connect()
  await importInboxHistory(connections, bakeryId, actor.userId)
  const owner = await social()
  const first = await listInbox(owner, 0)
  assert.equal(first.conversations.length, 25)
  assert.equal(first.more, true)
  assert.equal(records()[0].page?.historyAt, undefined)
  assert.equal(records()[0].page?.history?.messenger, '25')
  assert.equal(meta.calls.filter(call => call.path === 'graph.facebook.com/900/conversations').length, 2)
  await importInboxHistory(connections, bakeryId, actor.userId)
  assert.equal(meta.calls.filter(call => call.path === 'graph.facebook.com/900/conversations').length, 2)
  const second = await listInbox(owner, 1)
  assert.equal(second.conversations.length, 1)
  assert.equal(second.more, false)
  const later = meta.calls.filter(call => call.path === 'graph.facebook.com/900/conversations')
  assert.equal(later.length, 3)
  assert.equal(later[2].params.get('after'), '25')
  assert.ok(records()[0].page?.historyAt)
  const chat = (await listInbox(owner, 0)).conversations.find(entry => entry.name === 'Customer 0')!
  const newest = await openConversation(owner, chat.id)
  assert.equal(newest.messages.length, 25)
  assert.equal(newest.older, true)
  assert.equal(newest.messages[0].text, 'Line 1')
  assert.equal(newest.messages.at(-1)?.text, 'Line 25')
  const older = await openConversation(owner, chat.id, 1)
  assert.equal(older.messages.length, 1)
  assert.equal(older.messages[0].text, 'Line 0')
  assert.equal(older.older, false)
  assert.equal(older.newer, true)
  const messageCalls = meta.calls.filter(call => call.path === 'graph.facebook.com/t_m0/messages' && call.method === 'GET')
  assert.equal(messageCalls.length, 1)
  assert.equal(messageCalls[0].params.get('after'), '25')
})

test('live inbox updates stay in the bakery and follow webhook events', async () => {
  const { connect, open, signIn, meta, workspace, connections, social } = await setUp()
  await connect()
  const other = await open('second')
  meta.user = '501'
  const pending = await signIn(other.signedIn, other.bakeryId)
  await confirmConnection(workspace, connections, other.actor, 'facebook', { bakeryId: other.bakeryId, connectionId: pending.connectionId, pageId: '901' })
  const owner = await social()
  assert.equal(await receiveMetaEvents(connections, event('page', '900', '600', { mid: 'live-1', text: 'First' })), 1)
  const [{ id }] = await listConversations(owner)
  const opened = await openConversation(owner, id)
  const before = await owner.store.pulse(owner.bakeryId)
  assert.ok((before?.seq ?? 0) >= 1)
  assert.equal(await receiveMetaEvents(connections, JSON.stringify({
    object: 'page',
    entry: [{ id: 900, messaging: [{ sender: { id: 600 }, recipient: { id: 900 }, timestamp: Date.now(), message: { mid: 'live-2', text: 'Second' } }] }],
  })), 1)
  const live = await liveInbox(owner, { id, known: opened.messages.map(line => line.id) })
  assert.equal(live.conversation?.lastText, 'Second')
  assert.equal(live.conversation?.unread, false)
  assert.deepEqual(live.messages?.map(line => line.text), ['Second'])
  assert.equal((await liveInbox(await openSocial(workspace, connections, other.actor, other.bakeryId))).conversations.length, 0)
  await assert.rejects(async () => liveInbox(await openSocial(workspace, connections, other.actor, owner.bakeryId)), WorkspaceForbiddenError)
  assert.equal(await receiveMetaEvents(connections, event('page', '900', '600', { mid: 'live-2', is_deleted: true })), 0)
  const afterUnsend = await liveInbox(owner, { id, known: [...opened.messages.map(line => line.id), live.messages![0].id] })
  assert.deepEqual(afterUnsend.removed, [live.messages![0].id])
  assert.equal(afterUnsend.conversation?.lastText, 'First')
  const pulse = await owner.store.pulse(owner.bakeryId)
  assert.ok((pulse?.seq ?? 0) > (before?.seq ?? 0))
})

test('standby, echoes and Instagram Page deliveries reach the inbox', async () => {
  const { connect, connections, social } = await setUp()
  await connect()
  const standby = JSON.stringify({
    object: 'page',
    entry: [{ id: '900', standby: [{ sender: { id: '600' }, recipient: { id: '900' }, timestamp: Date.now(), message: { mid: 'standby-1', text: 'Standby hello' } }] }],
  })
  assert.equal(await receiveMetaEvents(connections, standby), 1)
  assert.equal(await receiveMetaEvents(connections, event('page', '900', '600', { mid: 'echo-1', text: 'Page reply' }, Date.now(), true)), 1)
  const instagramOnPage = JSON.stringify({
    object: 'page',
    entry: [{
      id: '900',
      messaging: [{ sender: { id: '700' }, recipient: { id: '7' }, timestamp: Date.now(), message: { mid: 'ig-page-1', text: 'Instagram via Page' } }],
    }],
  })
  assert.equal(await receiveMetaEvents(connections, instagramOnPage), 1)
  const owner = await social()
  const chats = await listConversations(owner)
  assert.deepEqual(chats.map(chat => [chat.channel, chat.lastText]).sort(), [
    ['instagram', 'Instagram via Page'],
    ['messenger', 'Page reply'],
  ])
  const messenger = chats.find(chat => chat.channel === 'messenger')!
  const opened = await openConversation(owner, messenger.id)
  assert.deepEqual(opened.messages.map(line => [line.from, line.text]), [['customer', 'Standby hello'], ['bakery', 'Page reply']])
})

test('campaigns and products become drafts to edit', () => {
  const drafts = preparedDrafts(
    [{ id: 'c1', bakeryId: 'b', title: 'Fall', detail: 'Pumpkin', status: 'draft', createdBy: 'u', createdAt: now, updatedAt: now, posts: { facebook: { subject: '', body: 'Pumpkin week' } }, photoId: 'p1' }],
    [], 'Little Loaves',
  )
  assert.deepEqual(drafts[0], { id: 'campaign:c1', label: 'Campaign: Fall', campaignId: 'c1', message: 'Pumpkin week', photoId: 'p1' })
})
