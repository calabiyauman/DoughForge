import assert from 'node:assert/strict'
import test from 'node:test'
import { addCalendarDays } from '@/lib/trends/dates'
import { readCampaignStart, campaignLink } from '@/lib/workspace/campaignLinks'
import { WorkspaceForbiddenError, WorkspaceNotFoundError, WorkspaceValidationError } from '@/lib/workspace/errors'
import {
  compareBatches, MAX_CAMPAIGNS, MAX_IDEAS, MAX_PHOTO_TOTAL_BYTES, MAX_PHOTOS, openReminders, parseIdeaInput, parseReminderAnswer, planOf, writePosts,
} from '@/lib/workspace/marketing'
import { MemoryWorkspaceStore } from '@/lib/workspace/memoryStore'
import { parseBakeryRestoreInput } from '@/lib/workspace/restore'
import {
  addCatalogItem, answerReminder, approveCampaignDraft, calendarDateInTimeZone, deleteBakeryTenant, deleteCampaign, deleteIdea, deletePhoto, describePhoto,
  exportBakeryBackup, getCatalogPhotoForActor, getWorkspaceSnapshot, restoreBakeryFromBackup, saveCampaignDraft, saveIdea, uploadCatalogPhoto,
} from '@/lib/workspace/service'
import type { MembershipRole } from '@/lib/workspace/types'
import { parseCampaignDraftInput, parseCatalogPhotoUpload } from '@/lib/workspace/validation'
import { bakeryFor, now, product, setRole, stores } from '../helpers/assistantFixture'

const picture = (size = 3, caption?: string) => parseCatalogPhotoUpload('image/jpeg', new Uint8Array(size), caption)
const today = calendarDateInTimeZone(new Date(), 'America/New_York')
const plan = (changes: object = {}) => parseCampaignDraftInput({ title: 'Heart cookies', detail: 'By the dozen.', plannedOn: addCalendarDays(today, 2), channels: ['email', 'facebook'], price: '$30', ...changes })
const idea = (changes: object = {}) => parseIdeaInput({ name: 'Rye crackers', notes: 'Try caraway.', ...changes })

for (const [name, open] of stores) {
  test(`${name}: campaigns from before the calendar still open, edit and approve`, async () => {
    const store = await open()
    const { actor, bakery } = await bakeryFor(store)
    const old = await store.createCampaign(bakery.id, actor.userId, 'Old draft', 'Old words', now)
    assert.equal(old.plannedOn, undefined)
    assert.deepEqual(planOf((await getWorkspaceSnapshot(store, actor))!.campaigns[0]), planOf({}))
    // An edit that says nothing about the plan leaves it out.
    const edited = await saveCampaignDraft(store, actor, parseCampaignDraftInput({ title: 'Old draft', detail: 'New words' }), { campaignId: old.id })
    assert.deepEqual(planOf(edited), planOf({}))
    assert.equal((await approveCampaignDraft(store, actor, old.id)).status, 'approved')
    const planned = await saveCampaignDraft(store, actor, plan(), { campaignId: old.id })
    assert.equal(planned.status, 'draft')
    const [kept] = (await getWorkspaceSnapshot(store, actor))!.campaigns
    assert.deepEqual([kept.plannedOn, kept.channels, kept.price], [addCalendarDays(today, 2), ['facebook', 'email'], '$30'])
  })

  test(`${name}: employees plan posts, but can’t approve or delete others’ work`, async () => {
    const store = await open()
    const { actor, membership, bakery } = await bakeryFor(store)
    const photo = await store.createPhoto(bakery.id, picture(), now)
    const theirs = await store.createCampaign(bakery.id, 'someone-else', 'Theirs', 'Words', now)
    const as = (role: MembershipRole) => setRole(store, membership, role)

    await as('employee')
    const mine = await saveCampaignDraft(store, actor, plan({ photoId: photo.id }))
    await saveIdea(store, actor, idea())
    await answerReminder(store, actor, parseReminderAnswer({ key: 'weekly', days: 7 }))
    // Nobody recorded who added this one.
    await assert.rejects(describePhoto(store, actor, photo.id, 'Mine'), WorkspaceForbiddenError)
    await assert.rejects(deletePhoto(store, actor, photo.id), WorkspaceForbiddenError)
    await assert.rejects(approveCampaignDraft(store, actor, mine.id), WorkspaceForbiddenError)
    await assert.rejects(deleteCampaign(store, actor, theirs.id), WorkspaceForbiddenError)
    await deleteCampaign(store, actor, mine.id)

    await as('manager')
    await deleteCampaign(store, actor, theirs.id)
    assert.equal((await describePhoto(store, actor, photo.id, 'Hearts')).caption, 'Hearts')
    await deletePhoto(store, actor, photo.id)
    const left = (await getWorkspaceSnapshot(store, actor))!
    assert.deepEqual([left.campaigns, left.photos], [[], []])
  })

  test(`${name}: employees add photos, and change only their own that nobody else relies on`, async () => {
    const store = await open()
    const { actor, membership, bakery } = await bakeryFor(store)
    const others = await store.createPhoto(bakery.id, picture(), now, 'someone-else')
    await setRole(store, membership, 'employee')
    const mine = await uploadCatalogPhoto(store, actor, picture(3, 'Mine'))
    assert.equal(mine.addedBy, actor.userId)
    assert.equal((await store.getPhoto(mine.id))!.addedBy, actor.userId)
    const refused = async () => {
      await assert.rejects(describePhoto(store, actor, mine.id, 'New'), WorkspaceForbiddenError)
      await assert.rejects(deletePhoto(store, actor, mine.id), WorkspaceForbiddenError)
    }
    await assert.rejects(describePhoto(store, actor, others.id, 'New'), WorkspaceForbiddenError)
    await assert.rejects(deletePhoto(store, actor, others.id), WorkspaceForbiddenError)

    // Their own draft: a new name is fine, and deleting waits until the draft lets go of it.
    const draft = await saveCampaignDraft(store, actor, plan({ photoId: mine.id }))
    assert.equal((await describePhoto(store, actor, mine.id, 'Renamed')).caption, 'Renamed')
    await assert.rejects(deletePhoto(store, actor, mine.id), /Heart cookies/)
    await store.updateCampaignStatus(draft.id, 'approved', now)
    await refused()
    await store.deleteCampaign(bakery.id, draft.id)

    const theirs = await store.createCampaign(bakery.id, 'someone-else', 'Theirs', 'Words', now, { photoId: mine.id })
    await refused()
    await store.deleteCampaign(bakery.id, theirs.id)
    const item = await store.createCatalogItem(bakery.id, product({ photoId: mine.id }), now)
    await refused()
    await store.updateCatalogItem(item.id, product({ photoId: '' }), now)
    await deletePhoto(store, actor, mine.id)

    await setRole(store, membership, 'manager')
    await describePhoto(store, actor, others.id, 'Tray')
    await deletePhoto(store, actor, others.id)
    assert.deepEqual(await store.listPhotos(bakery.id), [])
  })

  test(`${name}: one bakery can’t see, use or change another’s photos, posts, ideas or reminders`, async () => {
    const store = await open()
    const first = await bakeryFor(store)
    const second = await bakeryFor(store, 'rival')
    const photo = await uploadCatalogPhoto(store, first.actor, picture(3, 'Ours'))
    const post = await saveCampaignDraft(store, first.actor, plan({ photoId: photo.id }))
    const kept = await saveIdea(store, first.actor, idea())
    await answerReminder(store, first.actor, { key: 'weekly', days: null })

    const theirs = (await getWorkspaceSnapshot(store, second.actor))!
    assert.deepEqual([theirs.photos, theirs.campaigns, theirs.ideas, theirs.reminderAnswers], [[], [], [], []])
    const missing = [WorkspaceNotFoundError, WorkspaceValidationError]
    for (const attempt of [
      () => getCatalogPhotoForActor(store, second.actor, photo.id), () => describePhoto(store, second.actor, photo.id, 'x'), () => deletePhoto(store, second.actor, photo.id),
      () => saveCampaignDraft(store, second.actor, plan({ photoId: photo.id })), () => saveCampaignDraft(store, second.actor, plan(), { campaignId: post.id }),
      () => deleteCampaign(store, second.actor, post.id), () => saveIdea(store, second.actor, idea(), { ideaId: kept.id }), () => deleteIdea(store, second.actor, kept.id),
      () => answerReminder(store, second.actor, { key: `price:${post.id}`, days: 1 }),
    ]) await assert.rejects(attempt, (error: unknown) => missing.some((kind) => error instanceof kind), String(attempt))
    for (const attempt of [
      () => saveIdea(store, second.actor, idea(), { bakeryId: first.bakery.id }), () => deleteCampaign(store, second.actor, post.id, first.bakery.id),
    ]) await assert.rejects(attempt)

    const ours = (await getWorkspaceSnapshot(store, first.actor))!
    assert.deepEqual([ours.photos[0].caption, ours.campaigns[0].title, ours.ideas.length, ours.reminderAnswers.length], ['Ours', 'Heart cookies', 1, 1])
  })

  test(`${name}: a photo in use stays, and says where it’s used`, async () => {
    const store = await open()
    const { actor } = await bakeryFor(store)
    const photo = await uploadCatalogPhoto(store, actor, picture())
    const post = await saveCampaignDraft(store, actor, plan({ photoId: photo.id }))
    const item = await addCatalogItem(store, actor, product({ photoId: photo.id }))
    await assert.rejects(deletePhoto(store, actor, photo.id), /Bun and Heart cookies/)
    await deleteCampaign(store, actor, post.id)
    await assert.rejects(deletePhoto(store, actor, photo.id), new RegExp(item.name))
  })

  test(`${name}: photos, campaigns and ideas have limits`, async () => {
    const store = await open()
    const { actor, bakery } = await bakeryFor(store)
    for (let index = 0; index < MAX_IDEAS; index++) await store.saveIdea({ ...idea({ name: `Idea ${index}` }), id: `i${index}`, bakeryId: bakery.id, createdBy: 'u', createdAt: now, updatedAt: now })
    await assert.rejects(saveIdea(store, actor, idea()), /up to 200 ideas/)
    // Editing one still works when the list is full.
    await saveIdea(store, actor, idea({ name: 'Idea 0', notes: 'More' }), { ideaId: 'i0' })
    await assert.rejects(saveIdea(store, actor, idea({ name: 'IDEA 1' }), { ideaId: 'i0' }), /already saved/)

    for (let index = 0; index < MAX_CAMPAIGNS; index++) await store.createCampaign(bakery.id, 'u', `Post ${index}`, 'Words', now)
    await assert.rejects(saveCampaignDraft(store, actor, plan()), WorkspaceValidationError)

    for (let index = 0; index < MAX_PHOTOS; index++) await store.createPhoto(bakery.id, picture(), now)
    await assert.rejects(uploadCatalogPhoto(store, actor, picture()), /up to 200 photos/)
  })

  test(`${name}: all of it is in the backup, comes back from it, and goes with the bakery`, async () => {
    const store = await open()
    const { actor, bakery } = await bakeryFor(store)
    const photo = await uploadCatalogPhoto(store, actor, picture(3, 'Hearts'))
    await saveCampaignDraft(store, actor, plan({ photoId: photo.id, posts: { email: { subject: 'Hearts', body: 'Hello' } } }))
    await saveIdea(store, actor, idea({ test: { price: 3, a: { change: 'Plain', cost: 10, made: 24 }, b: {}, pick: 'a' } }))
    await answerReminder(store, actor, { key: 'weekly', days: null })
    const before = (await getWorkspaceSnapshot(store, actor))!
    const backup = JSON.parse(JSON.stringify(await exportBakeryBackup(store, actor)))
    assert.deepEqual([backup.campaigns.length, backup.ideas.length, backup.reminderAnswers.length, backup.photos[0].caption], [1, 1, 1, 'Hearts'])

    await saveIdea(store, actor, idea({ name: 'Added later' }))
    await saveCampaignDraft(store, actor, plan({ title: 'Added later' }))
    await restoreBakeryFromBackup(store, actor, parseBakeryRestoreInput({ confirm: bakery.storefront.slug, export: backup, dryRun: false }))
    const after = (await getWorkspaceSnapshot(store, actor))!
    const facts = ({ campaigns, ideas, reminderAnswers }: typeof after) => ({
      campaigns: campaigns.map(({ title, plannedOn, posts, photoId }) => ({ title, plannedOn, posts, photoId })),
      ideas: ideas.map(({ name: title, notes, test: batches }) => ({ title, notes, batches })),
      answers: reminderAnswers.map(({ key, until }) => ({ key, until })),
    })
    assert.deepEqual(facts(after), facts(before))

    const old = { ...backup }
    delete old.ideas
    delete old.reminderAnswers
    await restoreBakeryFromBackup(store, actor, parseBakeryRestoreInput({ confirm: bakery.storefront.slug, export: old, dryRun: false }))
    assert.deepEqual((await getWorkspaceSnapshot(store, actor))!.ideas, [])

    await saveIdea(store, actor, idea())
    await answerReminder(store, actor, { key: 'weekly', days: 7 })
    await deleteBakeryTenant(store, actor, { confirm: bakery.storefront.slug })
    assert.deepEqual([await store.listIdeas(bakery.id), await store.listReminderAnswers(bakery.id), await store.listCampaigns(bakery.id), await store.listPhotos(bakery.id)], [[], [], [], []])
  })

  test(`${name}: reminders can be put off, turned off and turned back on`, async () => {
    const store = await open()
    const { actor } = await bakeryFor(store)
    const post = await saveCampaignDraft(store, actor, plan({ price: '' }))
    const asked = async () => {
      const { campaigns, reminderAnswers } = (await getWorkspaceSnapshot(store, actor))!
      return openReminders({ campaigns, answers: reminderAnswers, today }).map(({ key }) => key)
    }
    assert.deepEqual(await asked(), [`photo:${post.id}`, `price:${post.id}`])
    await answerReminder(store, actor, { key: `photo:${post.id}`, days: 1 })
    await answerReminder(store, actor, { key: `photo:${post.id}`, days: 7 })
    assert.deepEqual(await asked(), [`price:${post.id}`])
    assert.equal((await store.listReminderAnswers(post.bakeryId)).length, 1)
    await assert.rejects(answerReminder(store, actor, { key: `price:${post.id}`, days: null }), WorkspaceValidationError)
    await assert.rejects(answerReminder(store, actor, { key: 'price:nothing', days: 1 }), WorkspaceNotFoundError)

    await deleteCampaign(store, actor, post.id)
    assert.deepEqual(await store.listReminderAnswers(post.bakeryId), [])
    await saveCampaignDraft(store, actor, plan({ plannedOn: '' }))
    assert.deepEqual(await asked(), ['weekly'])
    await answerReminder(store, actor, { key: 'weekly', days: null })
    assert.deepEqual(await asked(), [])
    await answerReminder(store, actor, { key: 'weekly', days: 0 })
    assert.deepEqual(await asked(), ['weekly'])
  })
}

test('all of a bakery’s photos together stay under the limit', async () => {
  const store = new MemoryWorkspaceStore()
  const { actor, bakery } = await bakeryFor(store)
  const each = 1_500_000
  for (let index = 0; index < Math.floor(MAX_PHOTO_TOTAL_BYTES / each); index++) await store.createPhoto(bakery.id, { contentType: 'image/jpeg', bytes: { byteLength: each } as Uint8Array }, now)
  await assert.rejects(uploadCatalogPhoto(store, actor, picture(each)), /up to 100 MB/)
  assert.throws(() => picture(each + 1), /1\.5 MB/)
  assert.throws(() => parseCatalogPhotoUpload('image/svg+xml', new Uint8Array(3)), /JPEG, PNG, or WebP/)
})

test('plans, ideas and answers from the browser are checked', () => {
  for (const bad of [{ plannedOn: '2027-02-30' }, { plannedTime: '25:00' }, { link: 'javascript:alert(1)' }, { link: 'http://' }, { channels: ['tiktok'] }, { channels: 'email' },
    { price: 'x'.repeat(81) }, { posts: { email: { subject: 'x'.repeat(5_000), body: '' } } }, { posts: [] }, { photoId: 7 }]) assert.throws(() => plan(bad), WorkspaceValidationError, JSON.stringify(bad))
  for (const bad of [{ name: '' }, { url: 'data:text/html,x' }, { date: 'soon' }, { notes: 'x'.repeat(2_001) }, { test: { price: -1 } }, { test: { a: { cost: '5' } } }, { test: { pick: 'c' } }]) {
    assert.throws(() => idea(bad), WorkspaceValidationError, JSON.stringify(bad))
  }
  for (const bad of [{ key: 'weekly' }, { key: 'weekly', days: 400 }, { key: 'weekly', days: 1.5 }, { key: '$where', days: 1 }, { days: 1 }, null]) {
    assert.throws(() => parseReminderAnswer(bad), WorkspaceValidationError, JSON.stringify(bad))
  }
})

test('first drafts use the baker’s facts, and batch tests compare the cost of each item', () => {
  const posts = writePosts({ title: 'Heart cookies', detail: 'By the dozen.', plan: planOf({ price: '$30', pickup: 'Front door' }), bakery: 'Little Loaves' })
  assert.match(posts.facebook!.body, /By the dozen\.[\s\S]*Price: \$30\nPickup: Front door/)
  assert.equal(posts.email!.subject, 'Heart cookies | Little Loaves')
  const batch = (cost: number | null, made: number | null) => ({ change: '', cost, made })
  const compare = (a: ReturnType<typeof batch>, b: ReturnType<typeof batch>, price: number | null = 3) => compareBatches({ price, a, b, notes: '', pick: 'undecided' })
  assert.deepEqual(compare(batch(12, 24), batch(18, 24)), { a: { each: 0.5, left: 60 }, b: { each: 0.75, left: 54 }, note: 'Batch A costs $0.25 less per item.' })
  assert.deepEqual(compare(batch(12, 0), batch(18, 24), null), { a: null, b: { each: 0.75, left: null }, note: '' })
})

test('links that start a post carry only what the form knows', () => {
  const link = campaignLink({ date: '2027-02-14', title: 'Hearts & more' })
  const { search } = new URL(link, 'https://example.org')
  assert.deepEqual(readCampaignStart({ search, hash: '' }), { date: '2027-02-14', title: 'Hearts & more' })
  assert.deepEqual(readCampaignStart({ search: '', hash: `#campaigns${search}` }), { date: '2027-02-14', title: 'Hearts & more' })
  assert.equal(readCampaignStart({ search: '?date=2027-02-31&utm_source=x', hash: '' }), null)
})
