import { addCalendarDays } from '@/lib/trends/dates'
import { isCalendarDate } from './calendarDate'
import { WorkspaceValidationError } from './errors'
import { MARKETING_CHANNEL_CAPS } from './marketingDrafts'
import {
  BATCH_PICKS, CAMPAIGN_CHANNELS,
  type Bakery, type BatchTest, type Campaign, type CampaignChannel, type CampaignPlan, type CampaignPost, type CatalogItem, type CatalogPhoto, type IdeaInput, type ReminderAnswerInput,
} from './types'

// Limits for one bakery. MongoDB keeps each photo in its own document, far below its 16 MB
// limit, and an upload stays below Vercel's 4.5 MB request limit.
export const MAX_PHOTOS = 200
export const MAX_PHOTO_TOTAL_BYTES = 100_000_000
export const MAX_CAMPAIGNS = 1_000
export const MAX_IDEAS = 200
export const MAX_REMINDER_ANSWERS = 500

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const SUBJECT_MAX = 120
// How far ahead an answered reminder can be put off.
const PUT_OFF_DAYS = 30
export const REMINDER_OFF = '9999-12-31'

export function channelLabel(channel: CampaignChannel): string {
  switch (channel) {
    case 'facebook': return 'Facebook'
    case 'instagram': return 'Instagram'
    case 'email': return 'Email'
    default: {
      const exhaustive: never = channel
      return exhaustive
    }
  }
}

const plainDay = (day: string, options: Intl.DateTimeFormatOptions) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', ...options })

// "Sat, Jan 2", with the year when it isn't this one.
export function dayLabel(day: string, today: string): string {
  return plainDay(day, { weekday: 'short', month: 'short', day: 'numeric', ...(day.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }) })
}

export function timeLabel(time: string): string {
  return new Date(`2000-01-01T${time}:00Z`).toLocaleTimeString('en-US', { timeZone: 'UTC', hour: 'numeric', minute: '2-digit' })
}

export function whenLabel({ plannedOn, plannedTime }: Pick<CampaignPlan, 'plannedOn' | 'plannedTime'>, today: string): string {
  if (!plannedOn) return 'No date yet'
  return `${dayLabel(plannedOn, today)}${plannedTime ? ` at ${timeLabel(plannedTime)}` : ''}`
}

// Campaigns saved before December 27, 2026 have only a title and text.
export function planOf(campaign: Partial<CampaignPlan>): CampaignPlan {
  return {
    plannedOn: campaign.plannedOn ?? '', plannedTime: campaign.plannedTime ?? '', photoId: campaign.photoId ?? '',
    channels: campaign.channels ?? [], posts: campaign.posts ?? {},
    price: campaign.price ?? '', pickup: campaign.pickup ?? '', link: campaign.link ?? '', topic: campaign.topic ?? '',
  }
}

export function byPlannedDate(a: Campaign, b: Campaign): number {
  const [left, right] = [planOf(a), planOf(b)]
  return left.plannedOn.localeCompare(right.plannedOn) || left.plannedTime.localeCompare(right.plannedTime) || a.title.localeCompare(b.title)
}

type PhotoUsers = { catalog: readonly CatalogItem[]; campaigns: readonly Campaign[] }

// The names of the products and campaigns that show a photo.
export function photoUses(photoId: string, { catalog, campaigns }: PhotoUsers): string[] {
  return [
    ...catalog.filter((item) => item.photoId === photoId).map(({ name }) => name),
    ...campaigns.filter((campaign) => campaign.photoId === photoId).map(({ title }) => title),
  ]
}

// Employees can rename or delete a photo they added, until a product, an approved campaign or someone else's post uses it.
export function employeeCanChangePhoto(photo: CatalogPhoto, userId: string, { catalog, campaigns }: PhotoUsers): boolean {
  return photo.addedBy === userId
    && !catalog.some((item) => item.photoId === photo.id)
    && !campaigns.some((campaign) => campaign.photoId === photo.id && (campaign.status === 'approved' || campaign.createdBy !== userId))
}

// The bakery's own picture is changed on Bakery profile, so it isn't offered with the other photos.
export function libraryPhotos({ bakery, photos }: { bakery: Pick<Bakery, 'logoId'>; photos: readonly CatalogPhoto[] }): CatalogPhoto[] {
  return photos.filter(({ id }) => id !== bakery.logoId)
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new WorkspaceValidationError(['Expected a JSON object.'])
  return value as Record<string, unknown>
}

function text(value: unknown, label: string, max: number, issues: string[], required = false): string {
  if (value == null && !required) return ''
  if (typeof value !== 'string') {
    issues.push(`${label} must be text.`)
    return ''
  }
  const trimmed = value.trim()
  if (required && !trimmed) issues.push(`${label} is required.`)
  if (trimmed.length > max) issues.push(`${label} can have up to ${max.toLocaleString('en-US')} characters.`)
  return trimmed
}

export function safeLink(value: string): boolean {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol)
  } catch {
    return false
  }
}

function link(value: unknown, label: string, issues: string[]): string {
  const found = text(value, label, 500, issues)
  if (found && !safeLink(found)) issues.push(`${label} must start with https:// or http://.`)
  return found
}

function date(value: unknown, issues: string[]): string {
  const found = text(value, 'Date', 10, issues)
  if (found && !isCalendarDate(found)) issues.push('Choose a real date.')
  return found
}

function isChannel(value: unknown): value is CampaignChannel {
  return (CAMPAIGN_CHANNELS as readonly unknown[]).includes(value)
}

function posts(value: unknown, issues: string[]): CampaignPlan['posts'] {
  const found: CampaignPlan['posts'] = {}
  for (const [channel, entry] of Object.entries(record(value))) {
    if (!isChannel(channel)) {
      issues.push('Choose Facebook, Instagram or Email.')
      continue
    }
    const post = record(entry)
    const saved: CampaignPost = {
      subject: text(post.subject, 'Email subject', SUBJECT_MAX, issues),
      body: text(post.body, `${channelLabel(channel)} text`, MARKETING_CHANNEL_CAPS[channel], issues),
    }
    if (saved.body || saved.subject) found[channel] = saved
  }
  return found
}

// Only the fields that were sent, so an older caller can't clear a date or photo it doesn't know about.
export function parseCampaignPlan(value: unknown, issues: string[]): Partial<CampaignPlan> {
  const input = record(value)
  const plan: Partial<CampaignPlan> = {}
  if (input.plannedOn != null) plan.plannedOn = date(input.plannedOn, issues)
  if (input.plannedTime != null) {
    plan.plannedTime = text(input.plannedTime, 'Time', 5, issues)
    if (plan.plannedTime && !TIME.test(plan.plannedTime)) issues.push('Choose a real time.')
  }
  if (input.photoId != null) plan.photoId = text(input.photoId, 'Photo', 80, issues)
  if (input.price != null) plan.price = text(input.price, 'Price', 80, issues)
  if (input.pickup != null) plan.pickup = text(input.pickup, 'Pickup', 160, issues)
  if (input.link != null) plan.link = link(input.link, 'Order link', issues)
  if (input.topic != null) plan.topic = text(input.topic, 'Topic', 100, issues)
  if (input.channels != null) {
    if (!Array.isArray(input.channels) || !input.channels.every(isChannel)) issues.push('Choose Facebook, Instagram or Email.')
    else plan.channels = CAMPAIGN_CHANNELS.filter((channel) => (input.channels as unknown[]).includes(channel))
  }
  if (input.posts != null) plan.posts = posts(input.posts, issues)
  return plan
}

function amount(value: unknown, label: string, issues: string[]): number | null {
  if (value == null || value === '') return null
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1_000_000) {
    issues.push(`${label} must be a number from 0 to 1,000,000.`)
    return null
  }
  return value
}

function batchTest(value: unknown, issues: string[]): BatchTest {
  const input = record(value)
  const pick = BATCH_PICKS.find((entry) => entry === input.pick)
  if (input.pick != null && !pick) issues.push('Choose batch A, batch B or undecided.')
  const batch = (entry: unknown, name: string) => {
    const found = record(entry ?? {})
    return {
      change: text(found.change, `${name}: what you changed`, 300, issues),
      cost: amount(found.cost, `${name} cost`, issues),
      made: amount(found.made, `${name} amount made`, issues),
    }
  }
  return {
    price: amount(input.price, 'Selling price', issues),
    a: batch(input.a, 'Batch A'), b: batch(input.b, 'Batch B'),
    notes: text(input.notes, 'Test notes', 1_000, issues),
    pick: pick ?? 'undecided',
  }
}

export function parseIdeaInput(value: unknown): IdeaInput {
  const input = record(value)
  const issues: string[] = []
  const idea: IdeaInput = {
    name: text(input.name, 'Idea', 120, issues, true),
    topic: text(input.topic, 'Topic', 100, issues),
    url: link(input.url, 'Link', issues),
    notes: text(input.notes, 'Notes', 2_000, issues),
    date: date(input.date, issues),
    test: input.test == null ? null : batchTest(input.test, issues),
  }
  if (issues.length) throw new WorkspaceValidationError(issues)
  return idea
}

export function parseReminderAnswer(value: unknown): ReminderAnswerInput {
  const input = record(value)
  const issues: string[] = []
  const key = text(input.key, 'Reminder', 120, issues, true)
  if (key && !/^[a-z]+(:[\w-]+)?$/.test(key)) issues.push('Choose a reminder from the list.')
  const days = input.days
  if (days !== null && (typeof days !== 'number' || !Number.isInteger(days) || days < 0 || days > PUT_OFF_DAYS)) {
    issues.push('Choose when to be reminded again.')
  }
  if (issues.length) throw new WorkspaceValidationError(issues)
  return { key, days: days as number | null }
}

export type ReminderKind = 'photo' | 'price' | 'weekly'
export type Reminder = { key: string; kind: ReminderKind; campaignId: string; title: string; text: string }

export const WEEKLY_REMINDER = 'weekly'
const LOOK_AHEAD_DAYS = 14

// Questions worth answering before something is posted. Nothing here is sent to anyone.
export function openReminders({ campaigns, answers, today }: {
  campaigns: readonly Campaign[]
  answers: readonly { key: string; until: string }[]
  today: string
}): Reminder[] {
  const quiet = new Set(answers.filter(({ until }) => until > today).map(({ key }) => key))
  const through = addCalendarDays(today, LOOK_AHEAD_DAYS)
  const soon = campaigns.filter((campaign) => campaign.status === 'draft' && planOf(campaign).plannedOn >= today && planOf(campaign).plannedOn <= through).sort(byPlannedDate)
  const reminders = soon.flatMap((campaign): Reminder[] => {
    const plan = planOf(campaign)
    const about = { campaignId: campaign.id, title: campaign.title }
    return [
      ...(plan.photoId ? [] : [{ ...about, key: `photo:${campaign.id}`, kind: 'photo' as const, text: `Add a photo to ${campaign.title}` }]),
      ...(plan.price ? [] : [{ ...about, key: `price:${campaign.id}`, kind: 'price' as const, text: `Add a price to ${campaign.title}` }]),
    ]
  })
  const week = addCalendarDays(today, 7)
  // Bakeries that never plan campaigns aren't asked about them.
  if (campaigns.length && !campaigns.some((campaign) => planOf(campaign).plannedOn >= today && planOf(campaign).plannedOn < week)) {
    reminders.push({ key: WEEKLY_REMINDER, kind: 'weekly', campaignId: '', title: '', text: 'What’s special this week? Nothing is planned yet' })
  }
  return reminders.filter(({ key }) => !quiet.has(key))
}

// First words for each channel from what the baker typed. She edits them before using them.
export function writePosts({ title, detail, plan, bakery }: { title: string; detail: string; plan: CampaignPlan; bakery: string }): CampaignPlan['posts'] {
  const facts = [plan.price && `Price: ${plan.price}`, plan.pickup && `Pickup: ${plan.pickup}`, plan.link && `Order: ${plan.link}`].filter(Boolean)
  const fit = (channel: CampaignChannel, parts: string[]) => {
    const words = parts.filter(Boolean).join('\n\n')
    const cap = MARKETING_CHANNEL_CAPS[channel]
    return words.length <= cap ? words : `${words.slice(0, cap - 1).trimEnd()}…`
  }
  return {
    facebook: { subject: '', body: fit('facebook', [title, detail, facts.join('\n')]) },
    instagram: { subject: '', body: fit('instagram', [title, detail, facts.join(' · ')]) },
    email: { subject: `${title} | ${bakery}`.slice(0, SUBJECT_MAX), body: fit('email', ['Hello,', title, detail, facts.join('\n'), bakery]) },
  }
}

// A starting draft about any topic, for when there is no product to build from.
export function topicDraft({ title, detail, plan, bakery }: { title: string; detail: string; plan: Partial<CampaignPlan>; bakery: string }): CampaignPlan & { title: string; detail: string } {
  const name = title.trim().slice(0, 120)
  const words = detail.trim() || `Fresh from our kitchen at ${bakery}. Stop by or get in touch to order.`
  const base = { ...planOf(plan), topic: plan.topic || name.slice(0, 100), channels: [...CAMPAIGN_CHANNELS] }
  return { ...base, title: name, detail: words, posts: writePosts({ title: name, detail: words, plan: base, bakery }) }
}

type BatchResult = { each: number; left: number | null } | null

// What one item cost in each test batch, and what would be left if the whole batch sold.
export function compareBatches({ price, a, b }: BatchTest): { a: BatchResult; b: BatchResult; note: string } {
  const result = ({ cost, made }: BatchTest['a']): BatchResult =>
    cost === null || !made ? null : { each: cost / made, left: price === null ? null : price * made - cost }
  const [first, second] = [result(a), result(b)]
  if (!first || !second) return { a: first, b: second, note: '' }
  const gap = first.each - second.each
  const note = Math.abs(gap) < 0.005 ? 'Both batches cost the same per item.' : `Batch ${gap < 0 ? 'A' : 'B'} costs $${Math.abs(gap).toFixed(2)} less per item.`
  return { a: first, b: second, note }
}
