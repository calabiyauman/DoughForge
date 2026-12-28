import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { sectionFromHash } from '../components/demo/sections'
import { newStudioWork, studioWork } from '../lib/workspace/studioImport'

const script = readFileSync('public/studio-forward.js', 'utf8')

async function follow(hash: string, session: () => Promise<unknown>): Promise<string> {
  return new Promise((resolve) => {
    runInNewContext(script, {
      location: { hash, replace: resolve }, AbortSignal, Object,
      fetch: async () => ({ ok: true, json: session }),
    })
  })
}
const signedIn = async () => ({ user: { id: 'u' } })
const signedOut = async () => null

test('every old Studio link opens the matching page, or the demo for visitors', async () => {
  const links = [
    ['', '/workspace', '/demo'],
    ['#trends', '/workspace/trends#popular', '/demo#popular'],
    ['#videos', '/workspace/trends#videos', '/demo#videos'],
    ['#planner', '/workspace/trends#planner', '/demo#planner'],
    ['#photos', '/workspace/photos', '/demo#photos'],
    ['#campaigns', '/workspace/campaigns', '/demo#campaigns'],
    ['#calendar', '/workspace/calendar', '/demo#calendar'],
    ['#nudges', '/workspace/calendar#reminders', '/demo#reminders'],
    ['#settings', '/workspace/settings', '/demo'],
    ['#constructor', '/workspace', '/demo'],
  ]
  for (const [hash, workspace, demo] of links) {
    assert.equal(await follow(hash, signedIn), workspace, hash)
    assert.equal(await follow(hash, signedOut), demo, hash)
    assert.ok(existsSync(`app${workspace.split('#')[0]}/page.tsx`), workspace)
    if (demo.includes('#')) assert.ok(sectionFromHash(demo.slice(demo.indexOf('#'))), demo)
  }
  assert.equal(await follow('#videos', async () => { throw new Error('offline') }), '/demo#videos')
})

test('the forwarding page leaves saved work alone and works without the script', () => {
  const page = readFileSync('public/studio.html', 'utf8')
  assert.doesNotMatch(script + page, /indexedDB|localStorage|deleteDatabase/)
  assert.match(page, /noindex/)
  assert.match(page, /href="\/demo"/)
  assert.match(page, /href="\/workspace"/)
})

test('no page links to the old Studio', () => {
  for (const folder of ['app', 'components', 'lib', 'public']) {
    for (const file of readdirSync(folder, { recursive: true }) as string[]) {
      if (!/\.(tsx?|js|html)$/.test(file) || file.startsWith('studio')) continue
      const lines = readFileSync(`${folder}/${file}`, 'utf8').split('\n').filter((line) => /studio\.html/.test(line))
      // The admin report still names the views it had.
      assert.deepEqual(lines.filter((line) => !line.includes("case '/studio.html'")), [], file)
    }
  }
})

const picture = 'data:image/jpeg;base64,AAAA'
const saved = {
  posts: [
    { title: 'Sample tray', sample: true, copy: ['', '', ''] },
    { title: 'Heart cookies', detail: 'By the dozen', where: 'Front door', price: '$30', date: '2027-02-13', time: '09:00', photo: 11, url: 'https://example.com/order', topic: 'Cookies', copy: ['On Facebook', 'On Instagram', 'Heart cookies are back\nOrder by Friday.\nThanks'] },
    { title: 'Built-in photo', photo: 3, date: 'someday', time: '9am', url: 'javascript:alert(1)', copy: 'broken' },
    { title: '  ' }, null, 'nonsense',
  ],
  pics: [picture, picture, 'data:text/html;base64,AAAA'],
  avatar: picture,
  ideas: [{ name: 'Rye crackers', notes: 'Try caraway', url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa', date: '2027-01-02' }, { name: 'rye crackers' }, { notes: 'no name' }],
}

test('Studio work comes in without the samples, and unusable parts are left empty', () => {
  const work = studioWork(saved)
  assert.deepEqual(work.campaigns.map(({ input, photo }) => [input.title, photo]), [['Heart cookies', 1], ['Built-in photo', null]])
  const [{ input }] = work.campaigns
  assert.deepEqual(input.posts, {
    facebook: { subject: '', body: 'On Facebook' }, instagram: { subject: '', body: 'On Instagram' }, email: { subject: 'Heart cookies are back', body: 'Order by Friday.\nThanks' },
  })
  assert.deepEqual([input.plannedOn, input.plannedTime, input.pickup, input.link], ['2027-02-13', '09:00', 'Front door', 'https://example.com/order'])
  const second = work.campaigns[1].input
  assert.deepEqual([second.plannedOn, second.plannedTime, second.link, second.channels], ['', '', '', []])
  assert.equal(studioWork({ avatar: 'data:image/svg+xml;base64,AAAA' }).picture, '')
  for (const nothing of [null, undefined, 'x', {}, { posts: {}, pics: 'x', ideas: 4 }]) assert.deepEqual(studioWork(nothing), { campaigns: [], photos: [], ideas: [], picture: '' })
})

test('bringing Studio work in again adds nothing twice', () => {
  const work = studioWork(saved)
  const first = newStudioWork(work, { campaigns: [], ideas: [], photos: {}, hasLogo: false })
  assert.equal(first.picture, picture)
  assert.deepEqual([first.campaigns.length, first.photos.length, first.ideas.length], [2, 2, 1])
  const again = newStudioWork(work, { campaigns: first.campaigns.map(({ input }) => input), ideas: first.ideas, photos: { 0: 'a', 1: 'b' }, hasLogo: true })
  assert.deepEqual(again, { campaigns: [], photos: [], ideas: [], picture: '' })
  // Stopped halfway: only what's missing is left.
  assert.deepEqual(newStudioWork(work, { campaigns: [], ideas: [], photos: { 0: 'a' }, hasLogo: false }).photos, [{ index: 1, data: picture }])
})
