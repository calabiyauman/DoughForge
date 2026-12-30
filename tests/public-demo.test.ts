import assert from 'node:assert/strict'
import nodeCrypto from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import nodeUtil from 'node:util'
import ts from 'typescript'
import { demoLink, demoNavigation, sectionFromHash, SECTIONS, TOUR } from '../components/demo/sections'
import { createDemoAssistant, EXAMPLES } from '../lib/demo/assistant'
import { createDemoWorld, demoRequest, readDemo, type DemoWorld } from '../lib/demo/backend'
import { createHash, randomUUID } from '../lib/demo/browser/crypto'
import { isDeepStrictEqual } from '../lib/demo/browser/util'
import { workspaceNavigation } from '../lib/workspace/navigation'

const root = path.join(__dirname, '..')
const read = (file: string) => readFileSync(path.join(root, file), 'utf8')

async function withoutNetwork<T>(run: () => Promise<T>): Promise<T> {
  const real = globalThis.fetch
  const calls: unknown[] = []
  globalThis.fetch = (async (input: unknown) => {
    calls.push(input)
    throw new Error('The demo tried to use the network.')
  }) as typeof fetch
  try {
    const result = await run()
    assert.deepEqual(calls, [])
    return result
  } finally {
    globalThis.fetch = real
  }
}

async function send(world: DemoWorld, method: string, url: string, body?: object) {
  const response = await demoRequest(world, url, { method, ...(body && { body: JSON.stringify(body) }) })
  return { status: response.status, body: await response.json() }
}

test('demo visitors can confirm, email, mark ready, waste, reprice and import without the network', () => withoutNetwork(async () => {
  const world = await createDemoWorld()
  const before = await readDemo(world)
  const order = before.snapshot.requests.find(({ status }) => status === 'requested')!
  const ready = before.snapshot.requests.find(({ status }) => status === 'confirmed')!

  const preview = await send(world, 'GET', `/api/workspace/requests/${order.id}/email?kind=confirmed`)
  assert.equal(preview.status, 200)
  assert.match(preview.body.preview.to, /@example\.com$/)
  const confirmed = await send(world, 'PATCH', `/api/workspace/requests/${order.id}`, { status: 'confirmed', emailFingerprint: preview.body.preview.fingerprint })
  assert.equal(confirmed.body.request.status, 'confirmed')
  assert.equal((await send(world, 'PATCH', `/api/workspace/requests/${ready.id}`, { status: 'ready' })).body.request.status, 'ready')

  const flour = before.snapshot.ingredients.find(({ name }) => name === 'Bread flour')!
  const waste = await send(world, 'POST', '/api/workspace/inventory/waste', { ingredientId: flour.id, quantity: 2, occurredOn: world.today, note: '' })
  assert.equal(waste.status, 200)

  const loaf = before.snapshot.catalog.find(({ name }) => name === 'Sourdough loaf')!
  const priced = await send(world, 'PATCH', `/api/workspace/catalog/${loaf.id}`, { ...loaf, priceCents: 950, expectedUpdatedAt: loaf.updatedAt })
  assert.equal(priced.body.item?.priceCents, 950, JSON.stringify(priced.body))

  const after = await readDemo(world)
  assert.equal(after.emailResults[`${order.id}:confirmed`].message, 'Demo only. No real email was sent.')
  assert.equal(after.snapshot.ingredients.find(({ id }) => id === flour.id)?.onHandQuantity, flour.onHandQuantity - 2)

  const checked = await send(world, 'POST', '/api/workspace/sales/preview', { csv: world.sampleCsv })
  assert.equal(checked.status, 200, JSON.stringify(checked.body))
  // The sample bakery has two locations, so the file waits for one.
  assert.deepEqual([checked.body.preview.ready, checked.body.preview.location.needed], [false, true])
  const choices = { csv: world.sampleCsv, locationId: before.snapshot.locations[1].id }
  const chosen = await send(world, 'POST', '/api/workspace/sales/preview', choices)
  assert.equal((await send(world, 'POST', '/api/workspace/sales', { ...choices, confirm: chosen.body.preview.confirm })).body.imported, 5)

  // A new world starts from the beginning again.
  const fresh = await readDemo(await createDemoWorld())
  assert.equal(fresh.snapshot.requests.find(({ id }) => id === order.id)?.status, 'requested')
  assert.equal(fresh.snapshot.catalog.find(({ name }) => name === 'Sourdough loaf')?.priceCents, 900)
}))

test('a visitor can add a photo, plan a post with it, change it and delete both, all in the tab', () => withoutNetwork(async () => {
  const world = await createDemoWorld()
  const form = new FormData()
  form.set('file', new File([new Uint8Array([1, 2, 3])], 'photo.jpg', { type: 'image/jpeg' }))
  form.set('caption', 'Rye loaf')
  const added = await demoRequest(world, '/api/workspace/photos', { method: 'POST', body: form })
  const { photo } = await added.json()
  assert.equal(photo.caption, 'Rye loaf')
  assert.match(world.photos.get(photo.id)!, /^blob:/)
  assert.equal((await send(world, 'PATCH', `/api/workspace/photos/${photo.id}`, { caption: 'Dark rye' })).body.photo.caption, 'Dark rye')

  const plan = { title: 'Rye day', detail: 'Dark rye today.', plannedOn: world.today, photoId: photo.id }
  const { campaign } = (await send(world, 'POST', '/api/workspace/campaigns', plan)).body
  assert.equal((await readDemo(world)).todo.find(({ id }) => id === 'planned')?.text, '2 posts planned for today')
  assert.equal((await send(world, 'DELETE', `/api/workspace/photos/${photo.id}`)).status, 400)
  assert.equal((await send(world, 'PATCH', `/api/workspace/campaigns/${campaign.id}`, { ...plan, photoId: '', title: 'Rye again' })).body.campaign.title, 'Rye again')
  assert.equal((await send(world, 'DELETE', `/api/workspace/campaigns/${campaign.id}`)).status, 200)
  assert.equal((await send(world, 'DELETE', `/api/workspace/photos/${photo.id}`)).status, 200)

  const { idea } = (await send(world, 'POST', '/api/workspace/ideas', { name: 'Seeded rye' })).body
  assert.equal((await send(world, 'PATCH', `/api/workspace/ideas/${idea.id}`, { name: 'Rye crackers' })).body.idea.name, 'Rye crackers')
  assert.equal((await send(world, 'DELETE', `/api/workspace/ideas/${idea.id}`)).status, 200)
  assert.ok((await send(world, 'POST', '/api/workspace/reminders', { key: 'weekly', days: 7 })).body.answer)
  assert.equal((await send(world, 'GET', '/api/workspace/settings/specialties')).body.editable, false)

  // Every sample picture exists.
  const fresh = await createDemoWorld()
  for (const file of fresh.photos.values()) assert.ok(existsSync(path.join(root, 'public', file)), file)
}))

test('the demo inbox answers sample Messenger and Instagram messages without the network', () => withoutNetwork(async () => {
  const world = await createDemoWorld()
  const bakeryId = world.membership.bakeryId
  const listed = await send(world, 'POST', '/api/workspace/inbox', { bakeryId, action: 'list' })
  assert.equal(listed.status, 200)
  assert.equal(listed.body.conversations.length, 3)
  assert.deepEqual(listed.body.conversations.map(({ channel, name }: { channel: string; name: string }) => [channel, name]), [
    ['messenger', 'Maya Sample'], ['instagram', 'Noah Sample'], ['messenger', 'Lena Sample'],
  ])

  const opened = await send(world, 'POST', '/api/workspace/inbox', { bakeryId, action: 'open', id: 'demo-messenger-maya' })
  assert.equal(opened.body.conversation.unread, false)
  assert.match(opened.body.messages[0].text, /croissant/)

  const draft = await send(world, 'POST', '/api/workspace/inbox', { bakeryId, action: 'draft', id: 'demo-messenger-maya' })
  assert.match(draft.body.draft, /dozen/)
  assert.ok(Array.isArray(draft.body.drafts) && draft.body.drafts.length >= 2)
  assert.equal(draft.body.drafts[0], draft.body.draft)
  assert.equal((await send(world, 'POST', '/api/workspace/inbox', { bakeryId, action: 'send', id: 'demo-messenger-maya', text: draft.body.draft, paymentLink: '', key: 'one' })).status, 400)
  const sent = await send(world, 'POST', '/api/workspace/inbox', {
    bakeryId, action: 'send', id: 'demo-messenger-maya', approved: true, text: draft.body.draft, paymentLink: '', key: 'one',
  })
  assert.equal(sent.status, 200, JSON.stringify(sent.body))
  assert.equal(sent.body.messages.at(-1).from, 'bakery')
  const live = await send(world, 'POST', '/api/workspace/inbox', {
    bakeryId, action: 'live', id: 'demo-messenger-maya', known: opened.body.messages.map((line: { id: string }) => line.id),
  })
  assert.equal(live.status, 200)
  assert.equal(live.body.messages.at(-1).from, 'bakery')
  assert.equal(live.body.conversation.lastText, draft.body.draft)
  assert.equal(live.body.conversations[0].id, 'demo-messenger-maya')
  assert.equal((await send(world, 'POST', '/api/workspace/inbox', {
    bakeryId, action: 'send', id: 'demo-messenger-maya', approved: true, text: draft.body.draft, paymentLink: '', key: 'one',
  })).status, 409)

  const closed = await send(world, 'POST', '/api/workspace/inbox', {
    bakeryId, action: 'send', id: 'demo-messenger-lena', approved: true, text: 'Thanks, I’ll check.', paymentLink: '', key: 'late',
  })
  assert.equal(closed.status, 409)

  const products = (await readDemo(world)).snapshot.catalog
  const croissant = products.find(({ name }) => name === 'Butter croissant')!
  const location = (await readDemo(world)).snapshot.locations[0]
  const ordered = await send(world, 'POST', '/api/workspace/inbox', {
    bakeryId, action: 'order', id: 'demo-messenger-maya', customerName: 'Maya Sample', email: '', phone: '',
    preferredDate: world.today, fulfillment: 'pickup', locationId: location.id, items: [{ catalogItemId: croissant.id, quantity: 12 }], notes: '',
  })
  assert.equal(ordered.status, 200, JSON.stringify(ordered.body))
  assert.ok(ordered.body.conversation.requestId)
  assert.equal((await readDemo(world)).snapshot.requests.find(({ id }) => id === ordered.body.conversation.requestId)?.customerName, 'Maya Sample')

  await send(world, 'POST', '/api/workspace/inbox', { bakeryId, action: 'manual', id: 'demo-instagram-noah', manual: true })
  assert.equal((await send(world, 'POST', '/api/workspace/inbox', { bakeryId, action: 'draft', id: 'demo-instagram-noah' })).status, 400)
  assert.equal((await send(world, 'POST', '/api/workspace/inbox', { bakeryId, action: 'delete', id: 'demo-instagram-noah' })).status, 400)
  assert.equal((await send(world, 'POST', '/api/workspace/inbox', { bakeryId, action: 'delete', id: 'demo-instagram-noah', approved: true })).body.conversations.length, 2)

  const fresh = await createDemoWorld()
  assert.equal((await send(fresh, 'POST', '/api/workspace/inbox', { bakeryId: fresh.membership.bakeryId, action: 'list' })).body.conversations.length, 3)
}))

test('demo requests keep the real rules and refuse everything else', () => withoutNetwork(async () => {
  const world = await createDemoWorld()
  const done = (await readDemo(world)).snapshot.requests.find(({ status }) => status === 'completed')!
  assert.equal((await send(world, 'PATCH', `/api/workspace/requests/${done.id}`, { status: 'requested' })).status, 400)
  for (const [method, url] of [
    ['POST', '/api/workspace/delete'], ['GET', '/api/workspace/export'], ['POST', '/api/workspace/connections/square'],
    ['POST', '/api/workspace/assistant'], ['POST', '/api/auth/sign-in/email'], ['POST', '/api/early-access'], ['GET', 'https://example.com/'],
  ]) assert.equal((await send(world, method, url, method === 'POST' ? {} : undefined)).status, 404, `${method} ${url}`)
}))

test('every assistant example works, and a proposal changes nothing until it is confirmed once', () => withoutNetwork(async () => {
  for (const { id, question } of EXAMPLES) {
    const world = await createDemoWorld()
    let saved = 0
    const assistant = createDemoAssistant(world, async () => { saved++ })
    const reply = await assistant.ask(question)
    assert.doesNotMatch(reply, /couldn’t|already changed/i, id)
    const { actions } = await assistant.session.actions({ type: 'list', threadId: 'demo' })
    assert.equal(actions.length, id === 'bake' ? 0 : 1, id)
    const unchanged = JSON.stringify((await readDemo(world)).snapshot)
    assert.equal(saved, 0)
    if (!actions.length) continue
    await assistant.session.actions({ type: 'confirm', threadId: 'demo', id: actions[0].id })
    assert.equal(saved, 1)
    assert.notEqual(JSON.stringify((await readDemo(world)).snapshot), unchanged)
    await assert.rejects(assistant.session.actions({ type: 'confirm', threadId: 'demo', id: actions[0].id }), /expired/)
  }
}))

test('typed demo questions stay on sample data and never call a live model', () => withoutNetwork(async () => {
  const world = await createDemoWorld()
  const assistant = createDemoAssistant(world, async () => {})
  const waiting = await assistant.ask('Which order requests are waiting for a reply?')
  assert.match(waiting, /Alex Sample/)
  assert.match(waiting, /Jamie Sample/)
  const sold = await assistant.ask('What sold best in the last two weeks?')
  assert.match(sold, /sold the most/)
  const flour = await assistant.ask('How much bread flour do we have?')
  assert.match(flour, /Bread flour/)
  const hours = await assistant.ask('What hours and locations does this bakery have?')
  assert.match(hours, /Exampleville/)
  const typed = await assistant.ask('Please raise the sourdough price')
  assert.match(typed, /price change/)
  const { actions } = await assistant.session.actions({ type: 'list', threadId: 'demo' })
  assert.equal(actions.length, 1)
  const unknown = await assistant.ask('Can you email my real customers a coupon?')
  assert.match(unknown, /sample orders/)
  assert.match(unknown, /own workspace/)
  assert.doesNotMatch(unknown, /OpenAI|ChatGPT|live model/i)
}))

test('Recipe Lab can still fill a sample draft in the tab when live drafting is unavailable', () => withoutNetwork(async () => {
  const world = await createDemoWorld()
  const drafted = await send(world, 'POST', '/api/workspace/recipe-lab', { bakeryId: world.membership.bakeryId, notes: 'cinnamon rolls for Saturday', image: '' })
  assert.equal(drafted.status, 200, JSON.stringify(drafted.body))
  assert.equal(drafted.body.yieldQuantity, 24)
  assert.equal(drafted.body.ingredients[0].name, 'Bread flour')
  const revised = await send(world, 'POST', '/api/workspace/recipe-lab', {
    bakeryId: world.membership.bakeryId, notes: 'Make 12 instead', image: '', current: drafted.body,
  })
  assert.equal(revised.body.yieldQuantity, 12)
}))

test('sample data is fictional', async () => {
  const world = await createDemoWorld()
  const text = JSON.stringify({ snapshot: (await readDemo(world)).snapshot, inbox: world.inbox.chats })
  assert.doesNotMatch(text, /kay|rose\b|dougs/i)
  for (const [email] of text.matchAll(/[\w.+-]+@[\w.-]+/g)) assert.match(email, /@example\.com$/)
  for (const [, phone] of text.matchAll(/"phone":"([^"]*)"/g)) assert.match(phone, /^(555-01\d\d)?$/)
})

test('the browser stand-ins match Node', () => {
  for (const length of [0, 1, 54, 55, 56, 63, 64, 65, 119, 120, 1000]) {
    const text = 'é✓a'.repeat(length).slice(0, length)
    assert.equal(createHash('sha256').update(text).digest('hex'), nodeCrypto.createHash('sha256').update(text).digest('hex'), String(length))
  }
  assert.match(randomUUID(), /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/)
  const values = [null, undefined, 0, '', [], {}, [1], { a: 1 }, { a: undefined }, { b: undefined }, { a: [1, { b: 2 }] }, { a: [1, { b: 3 }] }, NaN]
  for (const a of values) for (const b of values) {
    assert.equal(isDeepStrictEqual(a, structuredClone(b)), nodeUtil.isDeepStrictEqual(a, structuredClone(b)), `${JSON.stringify(a)} ${JSON.stringify(b)}`)
  }
})

// Follows imports the way the bundler does, leaving out type-only ones.
function runtimeImports(entry: string) {
  const files = new Set<string>()
  const packages = new Set<string>()
  const queue = [path.join(root, entry)]
  for (let file = queue.pop(); file; file = queue.pop()) {
    if (files.has(file)) continue
    files.add(file)
    if (!/\.tsx?$/.test(file)) continue
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
      fileName: file, compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.Preserve },
    })
    for (const { fileName } of ts.preProcessFile(outputText, true, true).importedFiles) {
      if (!fileName.startsWith('.') && !fileName.startsWith('@/')) {
        packages.add(fileName)
        continue
      }
      const base = fileName.startsWith('@/') ? path.join(root, fileName.slice(2)) : path.resolve(path.dirname(file), fileName)
      const found = [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')].find((candidate) => /\.\w+$/.test(candidate) && existsSync(candidate))
      assert.ok(found, `${fileName} from ${file}`)
      queue.push(found)
    }
  }
  return { files: [...files].map((file) => path.relative(root, file).split(path.sep).join('/')), packages: [...packages] }
}

test('demo code cannot reach the database, sessions, email, Square or OpenAI', () => {
  const { files, packages } = runtimeImports('components/demo/DemoWorkspace.tsx')
  assert.ok(files.includes('lib/workspace/service.ts'))
  assert.deepEqual(packages.filter((name) => !/^(react|next\/(navigation|image|dynamic)|lucide-react|(node:)?(crypto|util)|zlib|clipper2-ts|three|@react-three\/fiber|three\/examples\/jsm\/controls\/OrbitControls\.js)$/.test(name)), [])
  assert.deepEqual(files.filter((file) => /mongo|session\.ts$|lib\/auth|resend|connections\/|assistant\/(handler|responses|mongo|chatkit)|app\/api|server\.ts$/i.test(file)
    && file !== 'components/workspace/assistant/session.ts'), [])
  // The form sends early-access requests, publicReadings reads the public trend feeds, and the cookie
  // cutter can ask for a drawing, as it does on /cutter. None of them save anything to a bakery. The rest is
  // shared code the demo never calls: the default backend it replaces and the signed-in chat session.
  const network = files.filter((file) => /\.tsx?$/.test(file) && /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket/.test(read(file)))
  assert.deepEqual(network.sort(), [
    'components/demo-booking/demoRequest.ts', 'components/demo/DemoAssistant.tsx', 'components/early-access/EarlyAccess.tsx', 'components/recipe-lab/Lab.tsx',
    'components/workspace/assistant/session.ts', 'components/workspace/backend.tsx',
    'lib/generators/AIShapeGenerator.ts', 'lib/trends/http.ts', 'lib/trends/publicReadings.ts',
  ])
  assert.match(read('components/demo/DemoAssistant.tsx'), /fetch\('\/api\/demo\/assistant'/)
  assert.match(read('components/recipe-lab/Lab.tsx'), /fetch\('\/api\/demo\/recipe'/)
  assert.doesNotMatch(read('components/demo/DemoAssistant.tsx') + read('components/recipe-lab/Lab.tsx'), /\/api\/workspace\/assistant|OPENAI_API_KEY/)
  // The feeds never carry a session, and the only thing sent is a ZIP code to look up.
  const feeds = read('lib/trends/publicReadings.ts')
  assert.match(feeds, /credentials: 'omit'/)
  assert.deepEqual([...feeds.matchAll(/'(\/api\/[\w/-]+)', \{\s*method: 'POST'/g)].map(([, url]) => url), ['/api/trends/events'])
  assert.doesNotMatch(feeds, /\/api\/workspace/)
  assert.doesNotMatch(files.filter((file) => (file.startsWith('lib/demo/') || file.startsWith('components/demo/')) && file !== 'components/demo/DemoAssistant.tsx').map(read).join('\n'),
    /\bfetch\(|localStorage|sessionStorage|document\.cookie|createAssistantSession/)
  assert.doesNotMatch(read('components/demo/DemoAssistant.tsx'), /localStorage|sessionStorage|document\.cookie|createAssistantSession/)
})

test('the signed-in workspace still needs an account and knows nothing about the demo', () => {
  function sources(folder: string): string[] {
    return readdirSync(path.join(root, folder), { withFileTypes: true }).flatMap((entry) => {
      const file = `${folder}/${entry.name}`
      return entry.isDirectory() ? sources(file) : /\.tsx?$/.test(entry.name) ? [file] : []
    })
  }
  const all = ['app', 'lib', 'components'].flatMap(sources)
  assert.deepEqual(all.filter((file) => !/^(app\/demo|app\/api\/demo|lib\/demo|components\/demo)\//.test(file) && /(lib|components)\/demo\//.test(read(file))), [])
  assert.match(read('app/workspace/layout.tsx'), /if \(!actor\) \{\s*redirect\('\/sign-in\?next=\/workspace'\)/)
  assert.match(read('middleware.ts'), /\/workspace/)
  // Health reports whether the service is up and holds no bakery data.
  for (const file of all.filter((name) => /^app\/api\/workspace\/(?!health\/).*route\.ts$/.test(name))) {
    // Meta calls the removal routes itself, signed with the app secret.
    assert.match(read(file), /requireWorkspaceActor\(|requireWorkspaceSession\(|getWorkspaceActor\(|assistantRequest\(|meta(?:Actions|Callback|Removal)\(/, file)
  }
  const meta = read('lib/connections/metaRoutes.ts')
  assert.equal(meta.match(/await requireWorkspaceSession\(\)/g)?.length, 2)
  assert.match(meta, /signedMetaUser\(/)
})

test('the demo has the real menu, tabs and page names', () => {
  const real = workspaceNavigation('owner')
  const demo = demoNavigation(real)
  assert.deepEqual(demo.map(({ label }) => label), real.map(({ label }) => label))
  assert.deepEqual(demo.find(({ id }) => id === 'orders')?.pages, [
    { label: 'Requests and pickups', href: '#orders' }, { label: 'Inbox', href: '#inbox' },
  ])
  assert.deepEqual(demo.find(({ id }) => id === 'marketing')?.pages, [
    { label: 'Campaigns', href: '#campaigns' }, { label: 'Calendar', href: '#calendar' }, { label: 'Photos', href: '#photos' }, { label: 'Trends and events', href: '#trends' },
  ])
  for (const { path: page } of SECTIONS) assert.ok(real.some(({ pages }) => pages.some(({ href }) => href === page)), page)
})

test('links inside the shared pages stay in the demo', () => {
  assert.equal(demoLink('/workspace/campaigns?date=2027-02-14&title=Hearts'), '#campaigns?date=2027-02-14&title=Hearts')
  assert.equal(demoLink('/workspace/calendar#reminders'), '#reminders')
  assert.equal(demoLink('/workspace/kitchen/recipe-lab?topic=Rye'), '#recipe-lab?topic=Rye')
  assert.equal(demoLink('/workspace/support'), '#overview')
  assert.equal(demoLink('/workspace/inbox'), '#inbox')
  assert.equal(demoLink('/workspace/shop#requests'), '#requests')
  assert.equal(sectionFromHash('#campaigns?new=1'), 'campaigns')
  for (const view of ['planner', 'popular', 'videos', 'ideas']) assert.equal(sectionFromHash(`#${view}`), 'trends')
})

test('section links and the tour stay in step', () => {
  for (const { id } of SECTIONS) assert.equal(sectionFromHash(`#${id}`), id)
  assert.equal(sectionFromHash('#manual-draft'), 'campaigns')
  assert.equal(sectionFromHash('#early-access'), null)
  assert.equal(sectionFromHash('#constructor'), null)
  assert.deepEqual(TOUR.map(({ section }) => section), ['overview', 'orders', 'inbox', 'ingredients', 'calendar', 'sales', 'assistant'])
})
