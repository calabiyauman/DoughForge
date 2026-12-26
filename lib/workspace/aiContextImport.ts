import { WorkspaceValidationError } from '@/lib/workspace/errors'
import { extractZipTextFiles, isZipArchive } from '@/lib/workspace/aiContextZip'
import {
  AI_CONTEXT_PROVIDERS,
  type AiContextConversationSummary,
  type AiContextCue,
  type AiContextImportInput,
  type AiContextImportRecord,
  type AiContextPack,
  type AiContextPreview,
  type AiContextProvider,
} from '@/lib/workspace/types'

const MAX_IMPORT_BYTES = 8_000_000
const MAX_CONVERSATIONS = 80
const MAX_EXCERPT = 280
const MAX_MESSAGE_CHARS = 4000
const INGREDIENT_NAMES = [
  'flour',
  'sugar',
  'butter',
  'eggs',
  'egg',
  'yeast',
  'salt',
  'milk',
  'cream',
  'cocoa',
  'chocolate',
  'cinnamon',
  'vanilla',
  'baking powder',
  'baking soda',
]

interface ParsedConversation {
  id: string
  title: string
  updatedAt: string
  text: string
  messageCount: number
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
}

function clip(value: string, limit: number): string {
  const trimmed = value.replace(/\s+/g, ' ').trim()
  return trimmed.length > limit ? `${trimmed.slice(0, limit - 1)}…` : trimmed
}

function stripHtml(value: string): string {
  return value.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
}

function uniqueCues(cues: AiContextCue[]): AiContextCue[] {
  const seen = new Set<string>()
  const next: AiContextCue[] = []
  for (const cue of cues) {
    const key = `${cue.kind}:${cue.name.toLowerCase()}`
    if (seen.has(key) || !cue.name.trim()) continue
    seen.add(key)
    next.push(cue)
    if (next.length >= 40) break
  }
  return next
}

function messageText(content: unknown): string {
  const record = asRecord(content)
  if (!record) return typeof content === 'string' ? content : ''
  if (typeof record.text === 'string' && record.text.trim()) return record.text
  if (Array.isArray(record.parts)) {
    return record.parts.map((part) => {
      if (typeof part === 'string') return part
      const partRecord = asRecord(part)
      return typeof partRecord?.text === 'string' ? partRecord.text : ''
    }).filter(Boolean).join('\n')
  }
  return ''
}

function chatgptConversations(value: unknown): ParsedConversation[] | null {
  if (!Array.isArray(value) || value.length === 0) return null
  const first = asRecord(value[0])
  if (!first || !asRecord(first.mapping)) return null
  return value.flatMap((entry, index) => {
    const conversation = asRecord(entry)
    const mapping = asRecord(conversation?.mapping)
    if (!conversation || !mapping) return []
    const messages: string[] = []
    let nodeId = typeof conversation.current_node === 'string' ? conversation.current_node : ''
    const seen = new Set<string>()
    while (nodeId && !seen.has(nodeId)) {
      seen.add(nodeId)
      const node = asRecord(mapping[nodeId])
      const message = asRecord(node?.message)
      const author = asRecord(message?.author)
      const role = typeof author?.role === 'string' ? author.role : ''
      const hidden = asRecord(message?.metadata)?.is_visually_hidden_from_conversation === true
      if (message && role !== 'system' && !hidden) {
        const text = clip(messageText(message.content), MAX_MESSAGE_CHARS)
        if (text) messages.push(text)
      }
      nodeId = typeof node?.parent === 'string' ? node.parent : ''
    }
    messages.reverse()
    const text = messages.join('\n')
    if (!text) return []
    return [{
      id: typeof conversation.conversation_id === 'string' ? conversation.conversation_id : `chatgpt-${index + 1}`,
      title: clip(typeof conversation.title === 'string' && conversation.title.trim() ? conversation.title : `ChatGPT conversation ${index + 1}`, 80),
      updatedAt: '',
      text,
      messageCount: messages.length,
    }]
  })
}

function claudeMessageText(message: Record<string, unknown>): string {
  if (Array.isArray(message.content)) {
    const blocks = message.content.flatMap((block) => {
      const record = asRecord(block)
      return record?.type === 'text' && typeof record.text === 'string' ? [record.text] : []
    })
    if (blocks.length > 0) return blocks.join('\n')
  }
  return typeof message.text === 'string' ? message.text.replace(/This block is not supported on your current device yet\./g, '') : ''
}

function claudeConversations(value: unknown): ParsedConversation[] | null {
  if (!Array.isArray(value) || value.length === 0) return null
  const first = asRecord(value[0])
  if (!first || !Array.isArray(first.chat_messages)) return null
  return value.flatMap((entry, index) => {
    const conversation = asRecord(entry)
    if (!conversation || !Array.isArray(conversation.chat_messages)) return []
    const messages = conversation.chat_messages.flatMap((item) => {
      const message = asRecord(item)
      if (!message) return []
      const text = clip(claudeMessageText(message), MAX_MESSAGE_CHARS)
      return text ? [text] : []
    })
    const text = messages.join('\n')
    if (!text) return []
    return [{
      id: typeof conversation.uuid === 'string' ? conversation.uuid : `claude-${index + 1}`,
      title: clip(typeof conversation.name === 'string' && conversation.name.trim() ? conversation.name : `Claude conversation ${index + 1}`, 80),
      updatedAt: typeof conversation.updated_at === 'string' ? conversation.updated_at : '',
      text,
      messageCount: messages.length,
    }]
  })
}

function geminiConversationId(entry: Record<string, unknown>): string {
  const urls = [
    typeof entry.titleUrl === 'string' ? entry.titleUrl : '',
    ...((Array.isArray(entry.details) ? entry.details : []).flatMap((detail) => {
      const record = asRecord(detail)
      return typeof record?.url === 'string' ? [record.url] : []
    })),
  ]
  for (const url of urls) {
    const match = url.match(/\/app\/(?:c\/)?([A-Za-z0-9_-]+)/)
    if (match?.[1] && match[1] !== 'app') return match[1]
  }
  return ''
}

function geminiPrompt(title: string): string {
  return title.replace(/^(Prompted|Asked:|Submitted query|Query submitted)\s+/i, '').trim()
}

function geminiConversations(value: unknown): ParsedConversation[] | null {
  if (!Array.isArray(value) || value.length === 0) return null
  const first = asRecord(value[0])
  if (!first) return null
  const looksGemini = first.header === 'Gemini Apps' || first.header === 'Gemini' || first.header === 'Bard'
    || (Array.isArray(first.products) && first.products.includes('Gemini Apps'))
    || typeof first.titleUrl === 'string' && first.titleUrl.includes('gemini.google.com')
  if (!looksGemini) return null

  const grouped = new Map<string, ParsedConversation>()
  value.forEach((entry, index) => {
    const record = asRecord(entry)
    if (!record) return
    const prompt = geminiPrompt(typeof record.title === 'string' ? record.title : '')
    const html = Array.isArray(record.safeHtmlItem)
      ? record.safeHtmlItem.map((item) => stripHtml(typeof asRecord(item)?.html === 'string' ? String(asRecord(item)?.html) : '')).filter(Boolean).join('\n')
      : ''
    const details = Array.isArray(record.details)
      ? record.details.flatMap((detail) => {
        const item = asRecord(detail)
        return typeof item?.value === 'string' ? [item.value] : []
      }).join('\n')
      : ''
    const text = clip([prompt, html || details].filter(Boolean).join('\n'), MAX_MESSAGE_CHARS * 2)
    if (!text) return
    const id = geminiConversationId(record) || `gemini-${index + 1}`
    const current = grouped.get(id)
    if (current) {
      current.text = `${current.text}\n${text}`
      current.messageCount += 1
      return
    }
    grouped.set(id, {
      id,
      title: clip(prompt || `Gemini conversation ${grouped.size + 1}`, 80),
      updatedAt: typeof record.time === 'string' ? record.time : '',
      text,
      messageCount: 1,
    })
  })
  return [...grouped.values()]
}

function detectProvider(value: unknown, requested: AiContextProvider | 'auto'): AiContextProvider {
  if (requested !== 'auto') return requested
  if (chatgptConversations(value)) return 'chatgpt'
  if (claudeConversations(value)) return 'claude'
  if (geminiConversations(value)) return 'gemini'
  return 'other'
}

function conversationsFor(value: unknown, provider: AiContextProvider): ParsedConversation[] {
  switch (provider) {
    case 'chatgpt':
      return chatgptConversations(value) ?? []
    case 'claude':
      return claudeConversations(value) ?? []
    case 'gemini':
      return geminiConversations(value) ?? []
    case 'other':
      return []
    default: {
      const exhaustive: never = provider
      return exhaustive
    }
  }
}

function extractCues(text: string): AiContextCue[] {
  const cues: AiContextCue[] = []
  const catalogPattern = /([A-Za-z][A-Za-z0-9' -]{2,40}?)\s+(?:for|at)\s+\$(\d+(?:\.\d{2})?)/g
  for (const match of text.matchAll(catalogPattern)) {
    const name = clip(match[1] ?? '', 80)
    const dollars = Number(match[2])
    if (!name || !Number.isFinite(dollars)) continue
    cues.push({
      kind: 'catalog',
      name,
      detail: `Imported price cue ${match[2]}. Confirm before listing.`,
      priceCents: Math.round(dollars * 100),
    })
  }
  const hoursPattern = /\b((?:mon|tue|wed|thu|fri|sat|sun)[a-z]*|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b[^.\n]{0,40}\b\d{1,2}(?::\d{2})?\s*(?:am|pm)?\s*[-–to]+\s*\d{1,2}(?::\d{2})?\s*(?:am|pm)?/gi
  for (const match of text.matchAll(hoursPattern)) {
    cues.push({
      kind: 'hours',
      name: clip(match[0], 80),
      detail: 'Hours cue from imported AI context. Confirm before changing the bakery schedule.',
      priceCents: null,
    })
  }
  const locationPattern = /\b(?:in|at)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?),\s*([A-Z]{2})\b/g
  for (const match of text.matchAll(locationPattern)) {
    cues.push({
      kind: 'location',
      name: `${match[1]}, ${match[2]}`,
      detail: 'Location cue from imported AI context. Confirm before changing bakery locations.',
      priceCents: null,
    })
  }
  const lower = text.toLowerCase()
  for (const ingredient of INGREDIENT_NAMES) {
    if (new RegExp(`\\b${ingredient}\\b`, 'i').test(lower)) {
      cues.push({
        kind: 'ingredient',
        name: ingredient,
        detail: 'Ingredient cue from imported AI context. Confirm quantity and unit before relying on it.',
        priceCents: null,
      })
    }
  }
  return uniqueCues(cues)
}

function summaries(conversations: ParsedConversation[]): AiContextConversationSummary[] {
  return conversations.slice(0, MAX_CONVERSATIONS).map((conversation) => ({
    id: conversation.id,
    title: conversation.title,
    excerpt: clip(conversation.text, MAX_EXCERPT),
    messageCount: conversation.messageCount,
  }))
}

function parseJsonText(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function pickExportText(files: Array<{ name: string; text: string }>): string {
  const ranked = [...files].sort((left, right) => {
    const score = (name: string) => {
      const lower = name.toLowerCase()
      if (lower.endsWith('conversations.json')) return 0
      if (lower.includes('myactivity') || lower.includes('my activity')) return 1
      if (lower.endsWith('.json')) return 2
      return 3
    }
    return score(left.name) - score(right.name)
  })
  return ranked[0]?.text ?? ''
}

export function previewAiContextFromInput(input: AiContextImportInput): AiContextPreview {
  const bytes = input.bytes
  if (bytes && bytes.byteLength > MAX_IMPORT_BYTES) {
    throw new WorkspaceValidationError(['AI context imports must be 8 MB or smaller.'])
  }
  let text = input.text.trim()
  if (bytes && bytes.byteLength > 0) {
    if (isZipArchive(bytes)) {
      text = pickExportText(extractZipTextFiles(bytes)).trim()
    } else {
      text = new TextDecoder('utf-8', { fatal: false }).decode(bytes).trim()
    }
  }
  if (!text) {
    throw new WorkspaceValidationError(['Paste notes or upload a ChatGPT, Claude, or Gemini export.'])
  }
  if (text.length > MAX_IMPORT_BYTES) {
    throw new WorkspaceValidationError(['AI context imports must be 8 MB or smaller.'])
  }

  const parsed = parseJsonText(text)
  if (parsed == null && input.provider !== 'auto' && input.provider !== 'other') {
    throw new WorkspaceValidationError(['That file did not contain readable ChatGPT, Claude, or Gemini conversations.'])
  }
  const provider = parsed == null ? (input.provider === 'auto' ? 'other' : input.provider) : detectProvider(parsed, input.provider)
  if (input.provider !== 'auto' && !(AI_CONTEXT_PROVIDERS as readonly string[]).includes(input.provider)) {
    throw new WorkspaceValidationError(['provider must be chatgpt, claude, gemini, or other.'])
  }
  const conversations = parsed == null
    ? [{
      id: 'pasted-notes',
      title: clip(input.filename || 'Pasted bakery notes', 80),
      updatedAt: '',
      text,
      messageCount: 1,
    }]
    : conversationsFor(parsed, provider)
  if (conversations.length === 0) {
    throw new WorkspaceValidationError(['That file did not contain readable ChatGPT, Claude, or Gemini conversations.'])
  }
  const combined = conversations.map((conversation) => `${conversation.title}\n${conversation.text}`).join('\n')
  const cues = extractCues(combined)
  const notes = [
    `${conversations.length} conversation${conversations.length === 1 ? '' : 's'} imported from ${provider}.`,
    'Preview first. Applying catalog or ingredient cues does not send data to the AI provider.',
    ...cues.filter((cue) => cue.kind === 'hours' || cue.kind === 'location' || cue.kind === 'note').map((cue) => `${cue.kind}: ${cue.name}`),
  ]
  return {
    provider,
    conversationCount: conversations.length,
    messageCount: conversations.reduce((total, conversation) => total + conversation.messageCount, 0),
    conversations: summaries(conversations),
    cues,
    notes,
  }
}

export function emptyAiContextPack(): AiContextPack {
  return {
    imports: [],
    conversationCount: 0,
    cueCount: 0,
    note: 'No AI account context has been imported yet. Official ChatGPT, Claude, and Gemini sign-in cannot read chat history, so DoughForge imports a bakery-owned export or pasted notes.',
  }
}

export function buildAiContextPack(imports: AiContextImportRecord[]): AiContextPack {
  if (imports.length === 0) return emptyAiContextPack()
  return {
    imports,
    conversationCount: imports.reduce((total, record) => total + record.conversationCount, 0),
    cueCount: imports.reduce((total, record) => total + record.cues.length, 0),
    note: 'Imported AI context stays on this bakery for later workspace and agent use. Public shop and site pages omit it.',
  }
}
