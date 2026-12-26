import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { deflateRawSync } from 'node:zlib'
import { MemoryWorkspaceStore } from '../lib/workspace/memoryStore'
import { KAY_AND_ROSE_PILOT_FIXTURE } from '../lib/workspace/pilotFixture'
import { previewAiContextFromInput } from '../lib/workspace/aiContextImport'
import { extractZipTextFiles } from '../lib/workspace/aiContextZip'
import { roleAllows } from '../lib/workspace/authorization'
import {
  applyAiContextImport,
  completeOnboarding,
  exportBakeryBackup,
  getBakeryAiContextPack,
  getPublicStorefront,
  previewAiContextImport,
  restoreBakeryFromBackup,
} from '../lib/workspace/service'
import {
  WorkspaceAuthError,
  WorkspaceForbiddenError,
  WorkspaceKillSwitchError,
  WorkspaceValidationError,
} from '../lib/workspace/errors'
import { parseAiContextImportInput } from '../lib/workspace/validation'
import type { WorkspaceActor } from '../lib/workspace/types'

const owner: WorkspaceActor = { userId: 'user-owner', email: 'owner@example.test', name: 'Owner' }
const otherOwner: WorkspaceActor = { userId: 'user-other', email: 'other@example.test', name: 'Other' }
const employee: WorkspaceActor = { userId: 'user-employee', email: 'employee@example.test', name: 'Employee' }

const CHATGPT_EXPORT = JSON.stringify([{
  title: 'Weekend specials',
  conversation_id: 'conv-chatgpt-1',
  current_node: 'a1',
  mapping: {
    root: {
      id: 'root',
      message: { author: { role: 'system' }, content: { content_type: 'text', parts: [''] } },
      parent: null,
      children: ['u1'],
    },
    u1: {
      id: 'u1',
      message: { author: { role: 'user' }, content: { content_type: 'text', parts: ['We sell cinnamon rolls for $4. Saturday 8:00-14:00 in Johnsonburg, PA. Flour and butter. SECRET CHAT'] } },
      parent: 'root',
      children: ['a1'],
    },
    a1: {
      id: 'a1',
      message: { author: { role: 'assistant' }, content: { content_type: 'text', parts: ['Cinnamon rolls for $4.00 on Saturday.'] } },
      parent: 'u1',
      children: [],
    },
    abandoned: {
      id: 'abandoned',
      message: { author: { role: 'user' }, content: { content_type: 'text', parts: ['Ignore this abandoned branch about secret tarts.'] } },
      parent: 'u1',
      children: [],
    },
  },
}])

const CLAUDE_EXPORT = JSON.stringify([{
  uuid: 'claude-1',
  name: 'Cookie costing',
  updated_at: '2026-12-20T12:00:00.000Z',
  chat_messages: [
    { sender: 'human', text: 'placeholder', content: [{ type: 'text', text: 'Cookie box for $18. Eggs and sugar.' }] },
    { sender: 'assistant', text: 'This block is not supported on your current device yet.', content: [{ type: 'text', text: 'Cookie box for $18.00.' }] },
  ],
}])

const GEMINI_EXPORT = JSON.stringify([{
  header: 'Gemini Apps',
  title: 'Prompted Sourdough loaf for $8',
  titleUrl: 'https://gemini.google.com/app/c/gem-1',
  time: '2026-12-21T12:00:00.000Z',
  products: ['Gemini Apps'],
  safeHtmlItem: [{ html: '<p>Sourdough loaf for $8.00. Yeast and salt.</p>' }],
}])

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

function u16(value: number): Uint8Array {
  return Uint8Array.of(value & 255, (value >> 8) & 255)
}

function u32(value: number): Uint8Array {
  return Uint8Array.of(value & 255, (value >> 8) & 255, (value >> 16) & 255, (value >> 24) & 255)
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

function zipJson(name: string, text: string): Uint8Array {
  const nameBytes = new TextEncoder().encode(name)
  const raw = new TextEncoder().encode(text)
  const compressed = deflateRawSync(raw)
  const crc = crc32(raw)
  const local = concat([
    u32(0x04034b50), u16(20), u16(0), u16(8), u16(0), u16(0),
    u32(crc), u32(compressed.length), u32(raw.length), u16(nameBytes.length), u16(0),
    nameBytes, compressed,
  ])
  const central = concat([
    u32(0x02014b50), u16(20), u16(20), u16(0), u16(8), u16(0), u16(0),
    u32(crc), u32(compressed.length), u32(raw.length), u16(nameBytes.length), u16(0), u16(0),
    u16(0), u16(0), u32(0), u32(0), nameBytes,
  ])
  const eocd = concat([
    u32(0x06054b50), u16(0), u16(0), u16(1), u16(1), u32(central.length), u32(local.length), u16(0),
  ])
  return concat([local, central, eocd])
}

test('AI export parsers keep the visible ChatGPT branch and read Claude and Gemini files', () => {
  const chatgpt = previewAiContextFromInput(parseAiContextImportInput({ text: CHATGPT_EXPORT }))
  assert.equal(chatgpt.provider, 'chatgpt')
  assert.equal(chatgpt.conversationCount, 1)
  assert.equal(chatgpt.conversations[0]?.excerpt.includes('SECRET CHAT'), true)
  assert.equal(chatgpt.conversations[0]?.excerpt.includes('abandoned branch'), false)
  assert.equal(chatgpt.cues.some((cue) => cue.kind === 'catalog' && cue.priceCents === 400), true)
  assert.equal(chatgpt.cues.some((cue) => cue.kind === 'ingredient' && cue.name === 'flour'), true)

  const claude = previewAiContextFromInput(parseAiContextImportInput({ text: CLAUDE_EXPORT, provider: 'auto' }))
  assert.equal(claude.provider, 'claude')
  assert.equal(claude.cues.some((cue) => cue.kind === 'catalog' && cue.priceCents === 1800), true)
  assert.equal(claude.conversations[0]?.excerpt.includes('not supported on your current device'), false)

  const gemini = previewAiContextFromInput(parseAiContextImportInput({ text: GEMINI_EXPORT }))
  assert.equal(gemini.provider, 'gemini')
  assert.equal(gemini.cues.some((cue) => cue.name.toLowerCase().includes('sourdough')), true)

  const zipBytes = zipJson('conversations.json', CHATGPT_EXPORT)
  assert.equal(extractZipTextFiles(zipBytes)[0]?.text.includes('Weekend specials'), true)
  const fromZip = previewAiContextFromInput(parseAiContextImportInput({ filename: 'chatgpt.zip', bytes: zipBytes }))
  assert.equal(fromZip.provider, 'chatgpt')
})

test('imported AI context stays tenant-scoped and off the public shop', async () => {
  const store = new MemoryWorkspaceStore()
  const first = await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  await completeOnboarding(store, otherOwner, { ...KAY_AND_ROSE_PILOT_FIXTURE, name: 'Other Bakery' })
  store.seedMembership({
    id: 'membership-employee-context',
    bakeryId: first.bakery.id,
    userId: employee.userId,
    role: 'employee',
    createdAt: new Date().toISOString(),
  })

  const input = parseAiContextImportInput({ text: CHATGPT_EXPORT })
  const preview = await previewAiContextImport(store, owner, input)
  assert.equal(preview.provider, 'chatgpt')
  await assert.rejects(() => previewAiContextImport(store, employee, input, first.bakery.id), WorkspaceForbiddenError)
  await assert.rejects(() => getBakeryAiContextPack(store, otherOwner, first.bakery.id), WorkspaceForbiddenError)
  await assert.rejects(() => getBakeryAiContextPack(store, null), WorkspaceAuthError)
  assert.equal(roleAllows('employee', 'write-ai-context'), false)

  const applied = await applyAiContextImport(store, owner, input)
  assert.equal(applied.createdItems.some((name) => name.toLowerCase().includes('cinnamon')), true)
  const employeePack = await getBakeryAiContextPack(store, employee, first.bakery.id)
  assert.equal(employeePack.conversationCount, 1)
  const otherPack = await getBakeryAiContextPack(store, otherOwner)
  assert.equal(otherPack.conversationCount, 0)

  const shop = await getPublicStorefront(store, first.bakery.storefront.slug)
  const shopPayload = JSON.stringify(shop)
  assert.equal(shopPayload.includes('SECRET CHAT'), false)
  assert.equal(shopPayload.includes('Weekend specials'), false)
  assert.equal(shop.catalog.some((item) => item.name.toLowerCase().includes('cinnamon')), false)

  const backup = await exportBakeryBackup(store, owner)
  assert.equal(backup.aiContext.conversationCount, 1)
  await applyAiContextImport(store, owner, parseAiContextImportInput({ text: 'Temporary notes about rye bread for $9.' }))
  await restoreBakeryFromBackup(store, owner, {
    dryRun: false,
    confirm: first.bakery.storefront.slug,
    export: backup,
  })
  const restored = await getBakeryAiContextPack(store, owner)
  assert.equal(restored.conversationCount, 1)
  assert.equal(restored.imports[0]?.provider, 'chatgpt')
})

test('AI context import fails closed for empty files and the kill switch', async () => {
  const store = new MemoryWorkspaceStore()
  await completeOnboarding(store, owner, KAY_AND_ROSE_PILOT_FIXTURE)
  assert.throws(() => parseAiContextImportInput({ text: '   ' }), WorkspaceValidationError)
  assert.throws(() => previewAiContextFromInput(parseAiContextImportInput({ text: '{not json', provider: 'chatgpt' })), WorkspaceValidationError)
  await assert.rejects(
    () => previewAiContextImport(store, owner, parseAiContextImportInput({ text: CHATGPT_EXPORT }), undefined, {
      DOUGHFORGE_KILL_SWITCH: 'ai-context-import',
    }),
    WorkspaceKillSwitchError
  )
})

test('AI context import stays off public pages', () => {
  const root = path.join(__dirname, '..')
  const home = readFileSync(path.join(root, 'app/page.tsx'), 'utf8')
  const shop = readFileSync(path.join(root, 'app/shop/page.tsx'), 'utf8')
  const liveShop = readFileSync(path.join(root, 'app/shop/[slug]/page.tsx'), 'utf8')
  const workspace = readFileSync(path.join(root, 'app/workspace/context/page.tsx'), 'utf8')
  assert.match(workspace, /WorkspaceAiContextForm/)
  assert.doesNotMatch(home, /WorkspaceAiContextForm|aiContext/)
  assert.doesNotMatch(shop, /WorkspaceAiContextForm|aiContext/)
  assert.doesNotMatch(liveShop, /WorkspaceAiContextForm|aiContext/)
})
