import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { FACEBOOK_SCOPES, facebookOAuth, MESSAGING_SCOPES } from '@/lib/connections/meta'
import { confirmConnection, disconnect, finishConnection, startConnection, viewConnection } from '@/lib/connections/service'
import { savePaymentHandles } from '@/lib/payments/service'
import { chatLinksFor, publicChatLinks, saveChatButton } from '@/lib/social/chat'
import { inboxPaymentLine, listConversations, openConversation, sendReply } from '@/lib/social/inbox'
import { openSocial } from '@/lib/social/posts'
import { ensureSocialIndexes, socialStore } from '@/lib/social/store'
import { receiveMetaEvents } from '@/lib/social/webhook'
import { WorkspaceNotFoundError } from '@/lib/workspace/errors'
import { now } from '../helpers/assistantFixture'
import { connectionFixture, DAY } from '../helpers/connectionFixture'
import { FakeMeta, FB } from '../helpers/FakeMeta'

async function setUp() {
  const fixture = await connectionFixture()
  const meta = new FakeMeta()
  meta.permissions = [...FACEBOOK_SCOPES, ...MESSAGING_SCOPES]
  meta.pages.push({ id: '901', name: 'Second Shop', access_token: 'other-token', tasks: ['MANAGE'] })
  const { workspace, connections, mongo } = fixture
  connections.providers.facebook = facebookOAuth(FB, meta.send)
  connections.social = socialStore(mongo.db)
  await ensureSocialIndexes(mongo.db)
  const open = async (userId?: string) => {
    const bakery = await fixture.open(userId)
    const { bakeryId, actor, signedIn } = bakery
    await workspace.updateStorefront(bakeryId, { ...bakery.bakery.storefront, enabled: true, siteEnabled: true }, now)
    const connect = async (pageId = '900') => {
      const state = new URL(await startConnection(workspace, connections, signedIn, 'facebook', { bakeryId, consent: true })).searchParams.get('state')!
      await finishConnection(workspace, connections, signedIn, 'facebook', { state, code: 'code', error: '' })
      const { pending } = await viewConnection(workspace, connections, actor, 'facebook', bakeryId)
      await confirmConnection(workspace, connections, actor, 'facebook', { bakeryId, connectionId: pending!.connectionId, pageId })
    }
    const chat = (surface: 'shop' | 'site' = 'shop', env = {}) => publicChatLinks(workspace, async () => connections, bakery.bakery.storefront.slug, surface, env)
    return { ...bakery, connect, chat }
  }
  return { ...fixture, meta, open, first: await open() }
}

const expected = [{ channel: 'messenger', url: 'https://m.me/900' }, { channel: 'instagram', url: 'https://ig.me/m/flourhouse' }]

test('the chat button links only to the bakery’s own connected Page', async () => {
  const { first, open, meta } = await setUp()
  assert.deepEqual(await first.chat(), [])
  await first.connect()
  assert.deepEqual(await first.chat('shop'), expected)
  assert.deepEqual(await first.chat('site'), expected)
  assert.doesNotMatch(JSON.stringify(await first.chat()), new RegExp(`token|Flour House|${first.bakeryId}`))

  const second = await open('second')
  assert.deepEqual(await second.chat(), [])
  meta.user = '501'
  await second.connect('901')
  assert.deepEqual((await second.chat())[0], { channel: 'messenger', url: 'https://m.me/901' })
})

test('the chat button hides when switched off, paused, expired, closed or disconnected', async () => {
  const { first, workspace, connections } = await setUp()
  await first.connect()
  await saveChatButton(workspace, first.actor, false)
  assert.deepEqual(await first.chat(), [])
  await saveChatButton(workspace, first.actor, true)
  assert.deepEqual(await first.chat(), expected)

  connections.paused = true
  assert.deepEqual(await first.chat(), [])
  connections.paused = false
  assert.deepEqual(await first.chat('shop', { DOUGHFORGE_KILL_SWITCH: 'public-shop' }), [])
  assert.deepEqual(await publicChatLinks(workspace, async () => { throw new Error('down') }, first.bakery.storefront.slug, 'shop', {}), [])

  const { storefront } = first.bakery
  await workspace.updateStorefront(first.bakeryId, { ...storefront, enabled: false, siteEnabled: true }, now)
  assert.deepEqual(await first.chat('shop'), [])
  assert.deepEqual(await first.chat('site'), expected)
  await workspace.updateStorefront(first.bakeryId, { ...storefront, enabled: true }, now)

  const createdAt = (await connections.store.get(first.bakeryId, 'facebook', 'live'))!.createdAt
  first.age({ createdAt: new Date(Date.now() - 61 * DAY) })
  assert.deepEqual(await first.chat(), [])
  first.age({ createdAt })
  await disconnect(workspace, connections, first.actor, 'facebook', { bakeryId: first.bakeryId })
  assert.deepEqual(await first.chat(), [])
})

test('there is no chat button when messages don’t reach the inbox', async () => {
  const { first, meta } = await setUp()
  meta.subscribeFail = true
  await first.connect()
  assert.deepEqual(await first.chat(), [])
  const page = { id: '900', name: 'P', picture: '', instagramId: '7', instagramName: 'flourhouse', messaging: true }
  assert.deepEqual(chatLinksFor({ ...page, messaging: false }), [])
  assert.deepEqual(chatLinksFor({ ...page, id: '900/../x' }), [])
  assert.deepEqual(chatLinksFor({ ...page, instagramName: 'bad/name' }), [expected[0]])
  assert.deepEqual(chatLinksFor({ ...page, instagramId: '' }), [expected[0]])
})

test('a saved payment link can go in an inbox reply, beside the custom link', async () => {
  const { first, open, workspace, connections } = await setUp()
  await first.connect()
  await receiveMetaEvents(connections, JSON.stringify({ object: 'page', entry: [{ id: '900', time: Date.now(),
    messaging: [{ sender: { id: '600' }, recipient: { id: '900' }, timestamp: Date.now(), message: { mid: 'm1', text: 'Hi' } }] }] }))
  const social = await openSocial(workspace, connections, first.actor, first.bakeryId)
  const [{ id }] = await listConversations(social)
  await assert.rejects(inboxPaymentLine(social, { id, service: 'venmo' }), /Shop settings/)
  await savePaymentHandles(workspace, first.actor, { venmo: 'Flour-House', cashApp: '' })
  const { line, url } = await inboxPaymentLine(social, { id, service: 'venmo', amountCents: 2000 })
  assert.equal(url, 'https://venmo.com/Flour-House?txn=pay&amount=20.00&note=Bakery%20order')
  await sendReply(social, { id, approved: true, key: randomUUID(), text: line, paymentLink: url })
  assert.equal((await openConversation(social, id)).conversation.paymentLink, url)
  await sendReply(social, { id, approved: true, key: randomUUID(), text: 'Pay: https://pay.example/1', paymentLink: 'https://pay.example/1' })
  assert.equal((await openConversation(social, id)).conversation.paymentLink, 'https://pay.example/1')

  const second = await open('second')
  await assert.rejects(inboxPaymentLine(await openSocial(workspace, connections, second.actor, second.bakeryId), { id, service: 'venmo' }), WorkspaceNotFoundError)
})
