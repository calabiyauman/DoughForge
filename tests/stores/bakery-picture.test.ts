import assert from 'node:assert/strict'
import test from 'node:test'
import { WorkspaceForbiddenError, WorkspaceNotFoundError, WorkspaceValidationError } from '@/lib/workspace/errors'
import { libraryPhotos, MAX_PHOTO_TOTAL_BYTES, MAX_PHOTOS } from '@/lib/workspace/marketing'
import { MemoryWorkspaceStore } from '@/lib/workspace/memoryStore'
import { parseBakeryRestoreInput } from '@/lib/workspace/restore'
import {
  deleteBakeryTenant, deletePhoto, describePhoto, exportBakeryBackup, getCatalogPhotoForActor, getPublicBakerySite, getPublicBakerySitePhoto, getPublicStorefront,
  getPublicStorefrontPhoto, getWorkspaceSnapshot, removeBakeryLogo, restoreBakeryFromBackup, saveBakeryLogo, saveCampaignDraft, uploadCatalogPhoto,
} from '@/lib/workspace/service'
import type { WorkspaceStore } from '@/lib/workspace/store'
import type { Bakery } from '@/lib/workspace/types'
import { parseCampaignDraftInput, parseCatalogPhotoUpload } from '@/lib/workspace/validation'
import { bakeryFor, now, setRole, stores } from '../helpers/assistantFixture'

const picture = (size = 3) => parseCatalogPhotoUpload('image/jpeg', new Uint8Array(size))
const logoOf = async (store: WorkspaceStore, id: string) => (await store.getBakery(id))!.logoId
const publish = (store: WorkspaceStore, { id, storefront }: Bakery, open = true) => store.updateStorefront(id, { ...storefront, enabled: open, siteEnabled: open }, now)

for (const [name, open] of stores) {
  test(`${name}: owners and managers set, change and remove the bakery picture`, async () => {
    const store = await open()
    const { actor, membership, bakery } = await bakeryFor(store)
    const first = await saveBakeryLogo(store, actor, picture())
    assert.equal(await logoOf(store, bakery.id), first.id)

    await setRole(store, membership, 'employee')
    await assert.rejects(saveBakeryLogo(store, actor, picture()), WorkspaceForbiddenError)
    await assert.rejects(removeBakeryLogo(store, actor), WorkspaceForbiddenError)
    // An employee still sees it in the menu.
    assert.equal((await getCatalogPhotoForActor(store, actor, first.id)).photo.id, first.id)

    await setRole(store, membership, 'manager')
    const second = await saveBakeryLogo(store, actor, picture())
    assert.deepEqual([await logoOf(store, bakery.id), (await store.listPhotos(bakery.id)).map(({ id }) => id)], [second.id, [second.id]])
    // Other changes to the bakery keep it.
    await publish(store, bakery)
    assert.equal(await logoOf(store, bakery.id), second.id)

    await removeBakeryLogo(store, actor)
    await removeBakeryLogo(store, actor)
    assert.deepEqual([await logoOf(store, bakery.id), await store.listPhotos(bakery.id)], ['', []])
  })

  test(`${name}: the bakery picture stays out of Photos, posts and photo changes`, async () => {
    const store = await open()
    const { actor } = await bakeryFor(store)
    const logo = await saveBakeryLogo(store, actor, picture())
    const photo = await uploadCatalogPhoto(store, actor, picture())
    assert.deepEqual(libraryPhotos((await getWorkspaceSnapshot(store, actor))!).map(({ id }) => id), [photo.id])
    await assert.rejects(describePhoto(store, actor, logo.id, 'x'), /Bakery profile/)
    await assert.rejects(deletePhoto(store, actor, logo.id), /Bakery profile/)
    await assert.rejects(saveCampaignDraft(store, actor, parseCampaignDraftInput({ title: 'Post', detail: 'Words', photoId: logo.id })), WorkspaceValidationError)
  })

  test(`${name}: a bakery can’t read, replace or remove another’s picture`, async () => {
    const store = await open()
    const first = await bakeryFor(store)
    const second = await bakeryFor(store, 'rival')
    const logo = await saveBakeryLogo(store, first.actor, picture())
    await assert.rejects(getCatalogPhotoForActor(store, second.actor, logo.id), WorkspaceNotFoundError)
    await assert.rejects(saveBakeryLogo(store, second.actor, picture(), first.bakery.id))
    await assert.rejects(removeBakeryLogo(store, second.actor, first.bakery.id))
    await saveBakeryLogo(store, second.actor, picture())
    await removeBakeryLogo(store, second.actor)
    assert.equal(await logoOf(store, first.bakery.id), logo.id)
    assert.ok(await store.getPhoto(logo.id))
  })

  test(`${name}: public pages show only that picture, and only while they’re open`, async () => {
    const store = await open()
    const { actor, bakery } = await bakeryFor(store)
    const { slug } = bakery.storefront
    await publish(store, bakery)
    assert.equal('logoId' in (await getPublicStorefront(store, slug)).bakery, false)
    const logo = await saveBakeryLogo(store, actor, picture())
    const hidden = await uploadCatalogPhoto(store, actor, picture())
    assert.equal((await getPublicStorefront(store, slug)).bakery.logoId, logo.id)
    assert.equal((await getPublicBakerySite(store, slug)).bakery.logoId, logo.id)
    for (const read of [getPublicStorefrontPhoto, getPublicBakerySitePhoto]) {
      assert.equal((await read(store, slug, logo.id)).photo.id, logo.id)
      await assert.rejects(read(store, slug, hidden.id), WorkspaceNotFoundError)
    }

    // Another bakery's page can't be used to read it.
    const rival = await bakeryFor(store, 'rival')
    await publish(store, rival.bakery)
    for (const read of [getPublicStorefrontPhoto, getPublicBakerySitePhoto]) await assert.rejects(read(store, rival.bakery.storefront.slug, logo.id), WorkspaceNotFoundError)

    await publish(store, bakery, false)
    for (const read of [getPublicStorefrontPhoto, getPublicBakerySitePhoto]) await assert.rejects(read(store, slug, logo.id))
    await publish(store, bakery)
    await removeBakeryLogo(store, actor)
    for (const read of [getPublicStorefrontPhoto, getPublicBakerySitePhoto]) await assert.rejects(read(store, slug, logo.id), WorkspaceNotFoundError)
  })

  test(`${name}: the picture is in the backup, comes back from it, and goes with the bakery`, async () => {
    const store = await open()
    const { actor, bakery } = await bakeryFor(store)
    const logo = await saveBakeryLogo(store, actor, picture())
    const photo = await uploadCatalogPhoto(store, actor, picture())
    const restore = (backup: unknown) => restoreBakeryFromBackup(store, actor, parseBakeryRestoreInput({ confirm: bakery.storefront.slug, export: backup, dryRun: false }))
    const backup = JSON.parse(JSON.stringify(await exportBakeryBackup(store, actor)))
    assert.deepEqual([backup.bakery.logoId, backup.photos.length], [logo.id, 2])

    // A backup can't turn a public picture into a web page.
    backup.photos.forEach((entry: { contentType: string }) => { entry.contentType = 'text/html' })
    await restore(backup)
    assert.equal(await logoOf(store, bakery.id), logo.id)
    const kept = (await store.getPhoto(photo.id))!
    assert.deepEqual([kept.addedBy, kept.contentType], [actor.userId, 'image/jpeg'])

    // The file is gone by the time this older backup comes back, so the bakery has no picture.
    await removeBakeryLogo(store, actor)
    await restore(backup)
    assert.equal(await logoOf(store, bakery.id), '')

    await saveBakeryLogo(store, actor, picture())
    await deleteBakeryTenant(store, actor, { confirm: bakery.storefront.slug })
    assert.deepEqual(await store.listPhotos(bakery.id), [])
  })

  test(`${name}: the picture doesn’t use up one of the bakery’s photos`, async () => {
    const store = await open()
    const { actor, bakery } = await bakeryFor(store)
    await saveBakeryLogo(store, actor, picture())
    for (let index = 1; index < MAX_PHOTOS; index++) await store.createPhoto(bakery.id, picture(), now)
    await uploadCatalogPhoto(store, actor, picture())
    await assert.rejects(uploadCatalogPhoto(store, actor, picture()), /up to 200 photos/)
    await saveBakeryLogo(store, actor, picture())
  })
}

test('the picture counts towards the space for photos, without the one it replaces', async () => {
  const store = new MemoryWorkspaceStore()
  const { actor, bakery } = await bakeryFor(store)
  const fill = (byteLength: number) => store.createPhoto(bakery.id, { contentType: 'image/jpeg', bytes: { byteLength } as Uint8Array }, now)
  await fill(MAX_PHOTO_TOTAL_BYTES - 1_000)
  const logo = await saveBakeryLogo(store, actor, picture(1_000))
  await assert.rejects(uploadCatalogPhoto(store, actor, picture(1)), /up to 100 MB/)
  await saveBakeryLogo(store, actor, picture(1_000))
  assert.equal(await store.getPhoto(logo.id), null)
  await assert.rejects(saveBakeryLogo(store, actor, picture(1_001)), /up to 100 MB/)
  assert.throws(() => parseCatalogPhotoUpload('image/svg+xml', new Uint8Array(3)), WorkspaceValidationError)
})
